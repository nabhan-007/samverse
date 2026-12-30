import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cartApi = vi.hoisted(() => ({
  getPaymentAttempt: vi.fn(),
  verifyPayment: vi.fn(),
}));
const authUser = vi.hoisted(() => ({ _id: "u1", name: "Test" }));
const refreshCart = vi.hoisted(() => vi.fn());

vi.mock("../api/cart", () => cartApi);
vi.mock("../api/auth", () => ({ default: () => authUser }));
vi.mock("../context/ShopContext", () => ({ useShop: () => ({ refreshCart }) }));

import PaymentFailed from "./PaymentFailed";

const attempt = {
  attemptRef: "PAY-1",
  status: "failed",
  amount: 1250,
  orderRef: "SV-1",
  failureReason: "Payment cancelled by shopper.",
  codes: ["EID50"],
  addressId: "a1",
};

const renderPage = (ref = "PAY-1") =>
  render(
    <MemoryRouter initialEntries={[`/payment-failed/${ref}`]}>
      <Routes>
        <Route path="/payment-failed/:attemptRef" element={<PaymentFailed />} />
        <Route path="/checkout" element={<p>checkout marker</p>} />
        <Route path="/cart" element={<p>cart marker</p>} />
        <Route path="/products" element={<p>products marker</p>} />
        <Route path="/order-success/:orderRef" element={<p>success marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PaymentFailed", () => {
  it("explains the failure and retries checkout with the same address and coupon", async () => {
    cartApi.getPaymentAttempt.mockResolvedValueOnce(attempt);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Payment failed" })).toBeInTheDocument();
    expect(screen.getByText(/₹1,250/)).toBeInTheDocument();
    expect(screen.getByText("Payment cancelled by shopper.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try payment again" })).toHaveAttribute(
      "href",
      "/checkout?address=a1&codes=EID50",
    );
    expect(screen.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
    expect(screen.getByRole("link", { name: "Continue shopping" })).toHaveAttribute(
      "href",
      "/products",
    );

    fireEvent.click(screen.getByRole("link", { name: "Try payment again" }));
    expect(await screen.findByText("checkout marker")).toBeInTheDocument();
  });

  it("points to the order when the attempt is already paid", async () => {
    cartApi.getPaymentAttempt.mockResolvedValueOnce({
      ...attempt,
      status: "paid",
      failureReason: "",
    });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "This payment was successful" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View order" })).toHaveAttribute(
      "href",
      "/order-success/SV-1",
    );
  });

  it("does not offer a retry when payment was captured but no order was placed", async () => {
    cartApi.getPaymentAttempt.mockResolvedValueOnce({
      ...attempt,
      status: "paid_unplaced",
      failureReason: "Your cart has changed since you quoted it.",
    });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Payment received, order not placed" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Your cart has changed since you quoted it.")).toBeInTheDocument();
    expect(screen.getByText("PAY-1")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Try payment again" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
  });

  it("shows a neutral confirming state and retries verification on check again", async () => {
    cartApi.verifyPayment.mockResolvedValueOnce({ paid: true, orderRef: "SV-1" });
    cartApi.getPaymentAttempt.mockResolvedValueOnce({ ...attempt, status: "processing" });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Payment is being confirmed" }),
    ).toBeInTheDocument();
    cartApi.getPaymentAttempt.mockResolvedValueOnce({ ...attempt, status: "failed" });
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() =>
      expect(cartApi.verifyPayment).toHaveBeenCalledWith({ attemptRef: "PAY-1" }),
    );
    expect(refreshCart).toHaveBeenCalled();
    expect(await screen.findByRole("heading", { name: "Payment failed" })).toBeInTheDocument();
  });

  it("shows an unconfirmed state without a retry-payment link when nothing was verified", async () => {
    cartApi.getPaymentAttempt.mockResolvedValueOnce({ ...attempt, status: "created" });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Payment not confirmed yet" }),
    ).toBeInTheDocument();
    expect(screen.getByText("PAY-1")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Try payment again" })).toBeNull();
    expect(screen.getByRole("link", { name: "View orders" })).toHaveAttribute("href", "/orders");
  });

  it("shows a missing state for an unknown attempt", async () => {
    cartApi.getPaymentAttempt.mockRejectedValueOnce({ response: { status: 404 } });
    renderPage("PAY-UNKNOWN");

    expect(await screen.findByRole("heading", { name: "Payment not found" })).toBeInTheDocument();
  });
});
