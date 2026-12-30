import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
const cartApi = vi.hoisted(() => ({
  cancelPayment: vi.fn(),
  checkout: vi.fn(),
  createPaymentOrder: vi.fn(),
  getCart: vi.fn(),
  getPaymentAttempt: vi.fn(),
  getWallet: vi.fn(),
  listApplicableCoupons: vi.fn(),
  payWithWallet: vi.fn(),
  quoteCoupons: vi.fn(),
  verifyPayment: vi.fn(),
}));
const refreshCart = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());
const authUser = vi.hoisted(() => ({ _id: "u1", name: "Test" }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../api/cart", () => cartApi);
vi.mock("../api/auth", () => ({ default: () => authUser }));
vi.mock("../context/ShopContext", () => ({ useShop: () => ({ refreshCart }) }));
vi.mock("../utils/toast", () => ({ toast }));

import Checkout from "./Checkout";

const cartItems = [
  {
    productId: "p1",
    name: "Galaxy Test",
    variantId: null,
    quantity: 1,
    lineTotal: 100,
    available: true,
  },
];

const addresses = [
  {
    _id: "a1",
    name: "Home",
    address: "1 Road",
    city: "Calicut",
    state: "Kerala",
    pin: "673001",
    isDefault: true,
  },
  {
    _id: "a2",
    name: "Office",
    address: "2 Road",
    city: "Kochi",
    state: "Kerala",
    pin: "682001",
  },
];

const quote = (total, extra = {}) => ({
  items: cartItems,
  subtotal: 100,
  discounts: [],
  rejected: [],
  totalDiscount: 100 - total,
  total,
  ...extra,
});

const defer = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const renderCheckout = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Checkout />
    </MemoryRouter>,
  );

const renderRouted = (url = "/checkout?address=a1") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/order-success/:orderRef" element={<p>success marker</p>} />
        <Route path="/payment-failed/:attemptRef" element={<p>failed marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

const chooseOnline = async () => {
  await screen.findByRole("radio", { name: /Home/ });
  fireEvent.click(screen.getByRole("button", { name: /Payment/ }));
  fireEvent.click(screen.getByRole("radio", { name: /Pay online/ }));
  fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
  return screen.findByRole("button", { name: /^Place order/ });
};

const simulatorOrder = {
  attemptRef: "PAY-1",
  orderRef: "SV-1",
  mode: "simulator",
  keyId: "",
  razorpayOrderId: "order_sim_1",
  amount: 100,
  amountPaise: 10000,
  currency: "INR",
  customer: { name: "Test", email: "test@example.com", phone: "9876543210" },
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  cartApi.getCart.mockResolvedValue({ items: cartItems });
  api.get.mockResolvedValue({ data: { data: { addresses } } });
  cartApi.listApplicableCoupons.mockResolvedValue({ applicable: [], ineligible: [] });
  cartApi.quoteCoupons.mockResolvedValue(quote(100));
  cartApi.checkout.mockResolvedValue({ orderRef: "SV-TEST" });
  cartApi.createPaymentOrder.mockResolvedValue(simulatorOrder);
  cartApi.verifyPayment.mockResolvedValue({ paid: true, orderRef: "SV-1" });
  cartApi.cancelPayment.mockResolvedValue({ status: "failed" });
  cartApi.getWallet.mockResolvedValue({ balance: 0, transactions: [] });
  cartApi.payWithWallet.mockResolvedValue({ orderRef: "SV-WALLET", paymentMethod: "wallet" });
});

describe("Checkout", () => {
  it("keeps the address chosen in the cart and drops a rejected URL code with an inline reason", async () => {
    cartApi.quoteCoupons.mockResolvedValue(
      quote(100, {
        rejected: [{ code: "BAD", reason: "This coupon has expired" }],
      }),
    );
    renderCheckout("/checkout?codes=BAD&address=a2");

    expect(await screen.findByRole("radio", { name: /Office/ })).toBeChecked();
    await waitFor(() => expect(cartApi.quoteCoupons).toHaveBeenCalledWith(["BAD"], "a2"));
    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));

    expect(await screen.findByText("BAD: This coupon has expired")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove coupon BAD" })).toBeNull();

    const place = await screen.findByRole("button", { name: /^Place order/ });
    await waitFor(() => expect(place).not.toBeDisabled());
    fireEvent.click(place);
    await waitFor(() => expect(cartApi.checkout).toHaveBeenCalledWith([], "a2"));
  });

  it("shows a rejected URL code reason on first load with no discount", async () => {
    cartApi.quoteCoupons.mockResolvedValue(
      quote(100, {
        rejected: [{ code: "NO_SUCH_CODE", reason: "Unknown code" }],
      }),
    );
    renderCheckout("/checkout?codes=NO_SUCH_CODE");

    const status = await screen.findByText("NO_SUCH_CODE: Unknown code");
    expect(status).toHaveAttribute("role", "status");
    expect(cartApi.quoteCoupons).toHaveBeenCalledWith(["NO_SUCH_CODE"], "a1");
    expect(screen.queryByRole("button", { name: "Remove coupon NO_SUCH_CODE" })).toBeNull();
    expect(screen.getByText(/1 item · ₹100/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
    const place = await screen.findByRole("button", { name: /^Place order/ });
    expect(place).not.toBeDisabled();
    expect(screen.queryByText("Coupon savings")).toBeNull();
    fireEvent.click(place);
    await waitFor(() => expect(cartApi.checkout).toHaveBeenCalledWith([], "a1"));
  });

  it("falls back to the default address when the carried address no longer exists", async () => {
    renderCheckout("/checkout?address=deleted");

    expect(await screen.findByRole("radio", { name: /Home/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Office/ })).not.toBeChecked();
  });

  it("keeps the accepted quote when applying another code errors", async () => {
    cartApi.quoteCoupons
      .mockResolvedValueOnce(
        quote(90, { discounts: [{ code: "EID", discount: 10 }] }),
      )
      .mockRejectedValueOnce({ response: { data: { message: "Quote service down" } } });
    renderCheckout("/checkout?codes=EID&address=a1");

    await screen.findByRole("radio", { name: /Home/ });
    await waitFor(() => expect(cartApi.quoteCoupons).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
    expect(await screen.findByText("₹90")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("e.g. EID50"), {
      target: { value: "NEW" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByText("Quote service down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove coupon EID" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove coupon NEW" })).toBeNull();
    expect(screen.getByText("₹90")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Place order/ })).not.toBeDisabled();
  });

  it("shows the payable total on Place order and holds it while the order is pending", async () => {
    const pending = defer();
    cartApi.checkout.mockImplementationOnce(() => pending.promise);
    renderCheckout("/checkout?address=a1");

    await screen.findByRole("radio", { name: /Home/ });
    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
    const place = await screen.findByRole("button", { name: /^Place order/ });
    await waitFor(() => expect(place).not.toBeDisabled());
    expect(place).toHaveTextContent("100");

    fireEvent.click(place);
    const busy = await screen.findByRole("button", { name: "Placing your order…" });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(cartApi.checkout).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ orderRef: "SV-TEST" });
    });
    await waitFor(() => expect(cartApi.checkout).toHaveBeenCalledTimes(1));
  });

  it("holds Place order while a quote is running and ignores a stale reply", async () => {
    const first = defer();
    const second = defer();
    cartApi.quoteCoupons
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    renderCheckout("/checkout?codes=EID&address=a1");

    await waitFor(() => expect(cartApi.quoteCoupons).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
    const place = await screen.findByRole("button", { name: /^Place order/ });
    expect(place).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Delivery address/ }));
    fireEvent.click(await screen.findByRole("radio", { name: /Office/ }));
    await waitFor(() => expect(cartApi.quoteCoupons).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
    expect(await screen.findByRole("button", { name: /^Place order/ })).toBeDisabled();

    await act(async () => {
      second.resolve(
        quote(90, {
          discounts: [{ code: "EID", discount: 10 }],
        }),
      );
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /^Place order/ })).not.toBeDisabled());

    await act(async () => {
      first.resolve(
        quote(50, {
          discounts: [{ code: "EID", discount: 50 }],
        }),
      );
    });

    expect(screen.getByText("₹90")).toBeInTheDocument();
    expect(screen.queryByText("₹50")).toBeNull();
  });

  it("pays online through the local simulator and confirms the order", async () => {
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);

    expect(
      await screen.findByRole("dialog", { name: "Test payment simulator" }),
    ).toBeInTheDocument();
    expect(cartApi.createPaymentOrder).toHaveBeenCalledWith([], "a1");
    expect(cartApi.checkout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Pay ₹100" }));
    await waitFor(() =>
      expect(cartApi.verifyPayment).toHaveBeenCalledWith({
        attemptRef: "PAY-1",
        outcome: "success",
      }),
    );
    expect(await screen.findByText("success marker")).toBeInTheDocument();
    expect(refreshCart).toHaveBeenCalled();
  });

  it("sends a simulated payment failure to the failure page", async () => {
    cartApi.verifyPayment.mockResolvedValueOnce({
      paid: false,
      status: "failed",
      attemptRef: "PAY-1",
    });
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);
    fireEvent.click(await screen.findByRole("button", { name: "Fail payment" }));

    await waitFor(() =>
      expect(cartApi.verifyPayment).toHaveBeenCalledWith({
        attemptRef: "PAY-1",
        outcome: "failure",
      }),
    );
    expect(await screen.findByText("failed marker")).toBeInTheDocument();
  });

  it("cancels the simulator attempt and opens the failure page", async () => {
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel payment" }));

    await waitFor(() =>
      expect(cartApi.cancelPayment).toHaveBeenCalledWith(
        "PAY-1",
        "Payment cancelled by shopper.",
      ),
    );
    expect(await screen.findByText("failed marker")).toBeInTheDocument();
    expect(cartApi.verifyPayment).not.toHaveBeenCalled();
  });

  it("opens Razorpay Checkout with real keys and confirms the handler response", async () => {
    const opened = [];
    class FakeRazorpay {
      constructor(options) {
        this.options = options;
        opened.push(this);
      }
      on() {}
      open() {
        this.isOpen = true;
      }
    }
    window.Razorpay = FakeRazorpay;
    try {
      cartApi.createPaymentOrder.mockResolvedValueOnce({
        ...simulatorOrder,
        mode: "test",
        keyId: "rzp_test_key",
        razorpayOrderId: "order_test_1",
      });
      cartApi.verifyPayment.mockResolvedValueOnce({ paid: true, orderRef: "SV-1" });
      renderRouted();
      const place = await chooseOnline();
      fireEvent.click(place);

      await waitFor(() => expect(opened).toHaveLength(1));
      expect(opened[0].isOpen).toBe(true);
      expect(opened[0].options).toMatchObject({
        key: "rzp_test_key",
        amount: 10000,
        currency: "INR",
        order_id: "order_test_1",
      });

      act(() => {
        opened[0].options.handler({
          razorpay_order_id: "order_test_1",
          razorpay_payment_id: "pay_test_1",
          razorpay_signature: "sig_1",
        });
      });
      await waitFor(() =>
        expect(cartApi.verifyPayment).toHaveBeenCalledWith({
          attemptRef: "PAY-1",
          razorpayOrderId: "order_test_1",
          razorpayPaymentId: "pay_test_1",
          razorpaySignature: "sig_1",
        }),
      );
      expect(await screen.findByText("success marker")).toBeInTheDocument();
    } finally {
      delete window.Razorpay;
    }
  });

  it("marks the attempt failed when the Razorpay window is dismissed", async () => {
    const opened = [];
    class FakeRazorpay {
      constructor(options) {
        this.options = options;
        opened.push(this);
      }
      on() {}
      open() {}
    }
    window.Razorpay = FakeRazorpay;
    try {
      cartApi.createPaymentOrder.mockResolvedValueOnce({
        ...simulatorOrder,
        mode: "test",
        keyId: "rzp_test_key",
        razorpayOrderId: "order_test_1",
      });
      renderRouted();
      const place = await chooseOnline();
      fireEvent.click(place);
      await waitFor(() => expect(opened).toHaveLength(1));

      act(() => {
        opened[0].options.modal.ondismiss();
      });
      await waitFor(() =>
        expect(cartApi.cancelPayment).toHaveBeenCalledWith(
          "PAY-1",
          "Payment cancelled by shopper.",
        ),
      );
      expect(await screen.findByText("failed marker")).toBeInTheDocument();
    } finally {
      delete window.Razorpay;
    }
  });

  it("does not cancel a payment it cannot confirm and follows the recorded paid outcome", async () => {
    cartApi.verifyPayment.mockRejectedValueOnce(new Error("Network Error"));
    cartApi.getPaymentAttempt.mockResolvedValueOnce({ status: "paid", orderRef: "SV-1" });
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);
    fireEvent.click(await screen.findByRole("button", { name: /^Pay / }));

    expect(await screen.findByText("success marker")).toBeInTheDocument();
    expect(cartApi.getPaymentAttempt).toHaveBeenCalledWith("PAY-1");
    expect(cartApi.cancelPayment).not.toHaveBeenCalled();
    expect(refreshCart).toHaveBeenCalled();
  });

  it("sends a payment with no placed order to the failure page without cancelling", async () => {
    cartApi.verifyPayment.mockRejectedValueOnce(new Error("Network Error"));
    cartApi.getPaymentAttempt.mockResolvedValueOnce({
      status: "paid_unplaced",
      orderRef: "SV-1",
    });
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);
    fireEvent.click(await screen.findByRole("button", { name: /^Pay / }));

    expect(await screen.findByText("failed marker")).toBeInTheDocument();
    expect(cartApi.cancelPayment).not.toHaveBeenCalled();
  });

  it("keeps an unconfirmed payment neutral and locks a new attempt until it is resolved", async () => {
    cartApi.verifyPayment.mockRejectedValue(new Error("Network Error"));
    cartApi.getPaymentAttempt.mockResolvedValue({ status: "created", orderRef: "SV-1" });
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);
    fireEvent.click(await screen.findByRole("button", { name: /^Pay / }));

    expect(
      await screen.findByText(/Do not start a new payment/i, undefined, { timeout: 6000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText("failed marker")).toBeNull();
    expect(screen.queryByText("success marker")).toBeNull();
    expect(cartApi.cancelPayment).not.toHaveBeenCalled();
    expect(cartApi.getPaymentAttempt).toHaveBeenCalledTimes(4);
    expect(cartApi.verifyPayment).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("link", { name: "Check payment status" })).toHaveAttribute(
      "href",
      "/payment-failed/PAY-1",
    );
    expect(screen.getByRole("link", { name: "View orders" })).toHaveAttribute("href", "/orders");

    const payButton = screen.getByRole("button", { name: /^Place order/ });
    expect(payButton).toBeDisabled();
    fireEvent.click(payButton);
    expect(cartApi.createPaymentOrder).toHaveBeenCalledTimes(1);

    // The in-memory gateway proof still lets the shopper confirm manually.
    cartApi.verifyPayment.mockResolvedValueOnce({ paid: true, orderRef: "SV-1" });
    fireEvent.click(screen.getByRole("button", { name: "Retry confirmation" }));
    expect(await screen.findByText("success marker")).toBeInTheDocument();
    expect(cartApi.verifyPayment).toHaveBeenCalledTimes(3);
  }, 10000);

  it("keeps the shopper on checkout when the payment status cannot be read", async () => {
    cartApi.verifyPayment.mockRejectedValueOnce(new Error("Network Error"));
    cartApi.getPaymentAttempt.mockRejectedValueOnce(new Error("Network Error"));
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);
    fireEvent.click(await screen.findByRole("button", { name: /^Pay / }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /could not confirm this payment yet/i,
    );
    expect(screen.queryByText("failed marker")).toBeNull();
    expect(screen.queryByText("success marker")).toBeNull();
    expect(cartApi.cancelPayment).not.toHaveBeenCalled();
  });

  it("polls a processing payment and opens the order once it is paid", async () => {
    cartApi.verifyPayment.mockRejectedValueOnce(new Error("Network Error"));
    cartApi.getPaymentAttempt
      .mockResolvedValueOnce({ status: "processing", orderRef: "SV-1" })
      .mockResolvedValueOnce({ status: "paid", orderRef: "SV-1" });
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);
    fireEvent.click(await screen.findByRole("button", { name: /^Pay / }));

    expect(
      await screen.findByText("success marker", undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(cartApi.getPaymentAttempt).toHaveBeenCalledTimes(2);
    expect(cartApi.cancelPayment).not.toHaveBeenCalled();
  });

  it("stays on checkout and shows the server reason when the payment order fails", async () => {
    cartApi.createPaymentOrder.mockRejectedValueOnce({
      response: { data: { message: "Online payment is not configured yet." } },
    });
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Online payment is not configured yet.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("hides the wallet option when the balance is zero", async () => {
    renderRouted();
    await screen.findByRole("radio", { name: /Home/ });
    fireEvent.click(screen.getByRole("button", { name: /Payment/ }));
    expect(screen.queryByRole("radio", { name: /Pay from wallet/ })).toBeNull();
  });

  it("pays from the wallet balance and shows the option disabled when the balance is too low", async () => {
    cartApi.getWallet.mockResolvedValue({ balance: 100, transactions: [] });
    cartApi.payWithWallet.mockResolvedValueOnce({ orderRef: "SV-WALLET" });
    renderRouted();
    await screen.findByRole("radio", { name: /Home/ });
    fireEvent.click(screen.getByRole("button", { name: /Payment/ }));

    const wallet = await screen.findByRole("radio", { name: /Pay from wallet/ });
    fireEvent.click(wallet);
    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Place order/ }));

    await waitFor(() => expect(cartApi.payWithWallet).toHaveBeenCalledWith([], "a1"));
    expect(await screen.findByText("success marker")).toBeInTheDocument();
    expect(cartApi.createPaymentOrder).not.toHaveBeenCalled();
  });

  it("disables cash on delivery and defaults to online payment when an item is not COD eligible", async () => {
    cartApi.getCart.mockResolvedValue({
      items: [{ ...cartItems[0], codEligible: false }],
    });
    renderRouted();
    await screen.findByRole("radio", { name: /Home/ });
    fireEvent.click(screen.getByRole("button", { name: /Payment/ }));

    expect(screen.getByRole("radio", { name: /Cash on delivery/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Pay online/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /Review & place order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Place order/ }));

    await waitFor(() => expect(cartApi.createPaymentOrder).toHaveBeenCalledWith([], "a1"));
    expect(cartApi.checkout).not.toHaveBeenCalled();
  });

  it("disables the wallet option when the balance is below the total", async () => {
    cartApi.getWallet.mockResolvedValue({ balance: 50, transactions: [] });
    renderRouted();
    await screen.findByRole("radio", { name: /Home/ });
    fireEvent.click(screen.getByRole("button", { name: /Payment/ }));

    expect(await screen.findByRole("radio", { name: /Pay from wallet/ })).toBeDisabled();
    expect(screen.getByText(/Not enough to cover this order/)).toBeInTheDocument();
  });

  it("offers Retry when checkout fails to load and reloads on click", async () => {
    cartApi.getCart.mockRejectedValueOnce({
      response: { data: { message: "Checkout service down" } },
    });
    renderCheckout("/checkout?address=a1");

    expect(await screen.findByText("Checkout service down")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("radio", { name: /Home/ })).toBeInTheDocument();
  });

  it("focuses the simulator dialog and cancels the attempt on Escape", async () => {
    renderRouted();
    const place = await chooseOnline();
    fireEvent.click(place);

    const dialog = await screen.findByRole("dialog", { name: "Test payment simulator" });
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() =>
      expect(cartApi.cancelPayment).toHaveBeenCalledWith(
        "PAY-1",
        "Payment cancelled by shopper.",
      ),
    );
    expect(await screen.findByText("failed marker")).toBeInTheDocument();
  });
});
