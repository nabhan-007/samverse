import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
const cartApi = vi.hoisted(() => ({
  checkout: vi.fn(),
  getCart: vi.fn(),
  listApplicableCoupons: vi.fn(),
  quoteCoupons: vi.fn(),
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

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  cartApi.getCart.mockResolvedValue({ items: cartItems });
  api.get.mockResolvedValue({ data: { data: { addresses } } });
  cartApi.listApplicableCoupons.mockResolvedValue({ applicable: [], ineligible: [] });
  cartApi.quoteCoupons.mockResolvedValue(quote(100));
  cartApi.checkout.mockResolvedValue({ orderRef: "SV-TEST" });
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
    await waitFor(() => expect(cartApi.checkout).toHaveBeenCalledWith([], "a2", "cod"));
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
    await waitFor(() => expect(cartApi.checkout).toHaveBeenCalledWith([], "a1", "cod"));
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
    const busy = await screen.findByRole("button", { name: "Placing your order..." });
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
});
