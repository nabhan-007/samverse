import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cartApi = vi.hoisted(() => ({ getOrderByRef: vi.fn() }));

vi.mock("../api/cart", () => cartApi);

import OrderSuccess from "./OrderSuccess";

const order = {
  orderRef: "SV123",
  total: 250,
  items: [{ quantity: 1 }],
  address: null,
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/order-success/SV123"]}>
      <Routes>
        <Route path="/order-success/:orderRef" element={<OrderSuccess />} />
        <Route path="/products" element={<p>products marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("OrderSuccess", () => {
  it("blames a server failure on loading, not a missing order, and retries", async () => {
    cartApi.getOrderByRef.mockRejectedValueOnce({ response: { status: 500 } });
    renderPage();

    expect(await screen.findByRole("heading", { name: /load your order/i })).toBeInTheDocument();
    expect(screen.queryByText("Order not found")).toBeNull();

    cartApi.getOrderByRef.mockResolvedValueOnce(order);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("heading", { name: "Thank you for your order" })).toBeInTheDocument();
    expect(screen.getByText("SV123")).toBeInTheDocument();
  });

  it("still shows not found on a 404", async () => {
    cartApi.getOrderByRef.mockRejectedValueOnce({ response: { status: 404 } });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Order not found" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("asks a signed-out visitor to sign in on a 401", async () => {
    cartApi.getOrderByRef.mockRejectedValueOnce({ response: { status: 401 } });
    renderPage();

    expect(await screen.findByText(/Sign in with the account/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/signin?next=/order-success/SV123",
    );
  });

  it("confirms an online Razorpay payment instead of asking for cash on delivery", async () => {
    cartApi.getOrderByRef.mockResolvedValueOnce({
      ...order,
      paymentMethod: "razorpay",
      paymentStatus: "paid",
      razorpayPaymentId: "pay_test_123",
    });
    renderPage();

    expect(await screen.findByText(/We received ₹250 via Razorpay/)).toBeInTheDocument();
    expect(screen.getByText("Paid online · Razorpay")).toBeInTheDocument();
    expect(screen.getByText("pay_test_123")).toBeInTheDocument();
    expect(screen.queryByText(/Keep ₹250 ready to pay on delivery/)).toBeNull();
    expect(screen.queryByText("Pay on delivery")).toBeNull();
  });

  it("confirms a wallet payment instead of asking for cash on delivery", async () => {
    cartApi.getOrderByRef.mockResolvedValueOnce({
      ...order,
      paymentMethod: "wallet",
      paymentStatus: "paid",
    });
    renderPage();

    expect(await screen.findByText(/We received ₹250 from your wallet/)).toBeInTheDocument();
    expect(screen.getByText("Paid from wallet")).toBeInTheDocument();
    expect(screen.queryByText("Pay on delivery")).toBeNull();
  });
});
