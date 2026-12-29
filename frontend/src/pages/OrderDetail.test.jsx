import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cartApi = vi.hoisted(() => ({
  getOrderByRef: vi.fn(),
  cancelOrderItems: vi.fn(),
  requestReturn: vi.fn(),
}));
const authUser = vi.hoisted(() => ({ _id: "u1", name: "Test" }));

vi.mock("../api/cart", () => cartApi);
vi.mock("../api/auth", () => ({ default: () => authUser }));
vi.mock("../api/axios", () => ({ assetUrl: (path) => path }));
vi.mock("../utils/invoice", () => ({ downloadInvoice: vi.fn() }));

import OrderDetail from "./OrderDetail";

const order = {
  orderRef: "SV123",
  status: "placed",
  createdAt: "2026-12-20T10:00:00.000Z",
  items: [
    {
      _id: "i1",
      productId: "p1",
      name: "Galaxy Phone",
      variantLabel: "",
      quantity: 1,
      price: 100,
      lineTotal: 100,
      status: "active",
    },
  ],
  address: null,
  subtotal: 100,
  activeSubtotal: 100,
  totalDiscount: 0,
  amountDue: 100,
  discounts: [],
  statusHistory: [{ status: "placed", at: "2026-12-20T10:00:00.000Z" }],
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/orders/SV123"]}>
      <Routes>
        <Route path="/orders/:orderRef" element={<OrderDetail />} />
        <Route path="/signin" element={<p>signin marker</p>} />
        <Route path="/products" element={<p>products marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("OrderDetail", () => {
  it("shows a load failure with Retry on a server error, not not-found copy", async () => {
    cartApi.getOrderByRef.mockRejectedValueOnce({ response: { status: 500 } });
    renderPage();

    expect(await screen.findByRole("heading", { name: /load this order/i })).toBeInTheDocument();
    expect(screen.queryByText("Order not found")).toBeNull();

    cartApi.getOrderByRef.mockResolvedValueOnce(order);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("heading", { name: "SV123" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Galaxy Phone" })).toHaveAttribute(
      "href",
      "/products/p1",
    );
  });

  it("shows not found on a 404", async () => {
    cartApi.getOrderByRef.mockRejectedValueOnce({ response: { status: 404 } });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Order not found" })).toBeInTheDocument();
    expect(screen.getByText("This order does not exist, or it belongs to another account.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("gives small order actions a 24px target", async () => {
    cartApi.getOrderByRef.mockResolvedValueOnce(order);
    renderPage();

    expect(await screen.findByRole("heading", { name: "SV123" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel item" })).toHaveClass("min-h-6", "min-w-6");
    expect(screen.getByRole("button", { name: "Cancel entire order" })).toHaveClass(
      "min-h-6",
      "min-w-6",
    );
    expect(screen.getByRole("link", { name: "Contact support" })).toHaveClass("min-h-6");
  });

  it("shows the Razorpay payment reference and paid copy for an online order", async () => {
    cartApi.getOrderByRef.mockResolvedValueOnce({
      ...order,
      paymentMethod: "razorpay",
      paymentStatus: "paid",
      total: 100,
      razorpayPaymentId: "pay_test_999",
    });
    renderPage();

    expect(await screen.findByText("Paid online")).toBeInTheDocument();
    expect(screen.getByText(/₹100 was paid via Razorpay/)).toBeInTheDocument();
    expect(screen.getByText("pay_test_999")).toBeInTheDocument();
    expect(screen.getByText("Order total")).toBeInTheDocument();
    expect(screen.queryByText("Cash on delivery")).toBeNull();
  });

  it("shows wallet-paid orders and refunds returned to the wallet", async () => {
    cartApi.getOrderByRef.mockResolvedValueOnce({
      ...order,
      status: "cancelled",
      paymentMethod: "wallet",
      paymentStatus: "refunded",
      total: 100,
      refundedAmount: 100,
    });
    renderPage();

    expect(await screen.findByText("Refunded to wallet")).toBeInTheDocument();
    expect(screen.getByText(/₹100 has been returned to your wallet/)).toBeInTheDocument();
    expect(screen.getByText("Order total")).toBeInTheDocument();
  });
});
