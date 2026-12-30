import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
const cartApi = vi.hoisted(() => ({
  getCart: vi.fn(),
  removeFromCart: vi.fn(),
  setQuantity: vi.fn(),
  quoteCoupons: vi.fn(),
  listApplicableCoupons: vi.fn(),
}));
const refreshCart = vi.hoisted(() => vi.fn());
const wishlist = vi.hoisted(() => ({ ids: [], toggle: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ user: { _id: "u1", name: "Test" } }));
const guestCart = vi.hoisted(() => ({
  getGuestCart: vi.fn(),
  setGuestQuantity: vi.fn(),
  removeGuestItem: vi.fn(),
}));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../api/cart", () => cartApi);
vi.mock("../api/auth", () => ({ default: () => auth.user }));
vi.mock("../context/ShopContext", () => ({
  useShop: () => ({ refreshCart, wishlistIds: wishlist.ids, toggleWishlist: wishlist.toggle }),
}));
vi.mock("../utils/guestCart", () => guestCart);
vi.mock("../utils/toast", () => ({ toast }));

import Cart from "./Cart";

const renderCart = () =>
  render(
    <MemoryRouter initialEntries={["/cart"]}>
      <Cart />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  auth.user = { _id: "u1", name: "Test" };
  guestCart.getGuestCart.mockReset();
  guestCart.getGuestCart.mockResolvedValue([]);
  guestCart.setGuestQuantity.mockReset();
  guestCart.removeGuestItem.mockReset();
  cartApi.getCart.mockResolvedValue({
    items: [
      {
        productId: "p1",
        name: "Galaxy Test",
        variantId: null,
        quantity: 1,
        lineTotal: 100,
        price: 100,
        available: true,
      },
    ],
  });
  api.get.mockResolvedValue({
    data: {
      data: {
        addresses: [{ _id: "a1", name: "Home", city: "Calicut", isDefault: true }],
      },
    },
  });
  cartApi.removeFromCart.mockResolvedValue({ items: [] });
  wishlist.ids = [];
  wishlist.toggle.mockReset();
  wishlist.toggle.mockResolvedValue(true);
});

describe("Cart", () => {
  it("removes a line when decrementing from quantity 1 instead of sending quantity 0", async () => {
    renderCart();

    await screen.findByText("Galaxy Test");
    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity" }));

    await waitFor(() => expect(cartApi.removeFromCart).toHaveBeenCalledWith("p1", null));
    expect(cartApi.setQuantity).not.toHaveBeenCalled();
    expect(refreshCart).toHaveBeenCalled();
    expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
  });

  it("disables Increase when a line reaches its stock or the maximum quantity", async () => {
    cartApi.getCart.mockResolvedValue({
      items: [
        { productId: "p1", name: "Stock Capped", variantId: null, quantity: 2, stock: 2, price: 100, available: true },
        { productId: "p2", name: "Max Capped", variantId: null, quantity: 10, stock: 50, price: 100, available: true },
        { productId: "p3", name: "Room Left", variantId: null, quantity: 1, stock: 5, price: 100, available: true },
      ],
    });
    renderCart();

    await screen.findByText("Stock Capped");
    const plusButtons = screen.getAllByRole("button", { name: "Increase quantity" });
    expect(plusButtons[0]).toBeDisabled();
    expect(plusButtons[1]).toBeDisabled();
    expect(plusButtons[2]).toBeEnabled();
    expect(screen.getByText("Only 2 left")).toBeInTheDocument();
    expect(screen.getByText("Max 10 per item")).toBeInTheDocument();
  });

  it("disables Increase for unavailable, zero-stock, over-stock and unknown-stock lines", async () => {
    cartApi.getCart.mockResolvedValue({
      items: [
        { productId: "p1", name: "Unavailable Line", variantId: null, quantity: 1, stock: 5, price: 100, available: false },
        { productId: "p2", name: "Zero Stock", variantId: null, quantity: 1, stock: 0, price: 100, available: true },
        { productId: "p3", name: "Over Stock", variantId: null, quantity: 3, stock: 2, price: 100, available: true },
        { productId: "p4", name: "Unknown Stock", variantId: null, quantity: 10, price: 100, available: true },
      ],
    });
    renderCart();

    await screen.findByText("Unavailable Line");
    const plusButtons = screen.getAllByRole("button", { name: "Increase quantity" });
    const minusButtons = screen.getAllByRole("button", { name: "Decrease quantity" });
    for (const button of plusButtons) expect(button).toBeDisabled();
    for (const button of minusButtons) expect(button).toBeEnabled();
    expect(screen.getByText("Only 0 left")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left")).toBeInTheDocument();
    expect(screen.getByText("Max 10 per item")).toBeInTheDocument();
  });

  it("carries the chosen delivery address to checkout", async () => {
    renderCart();

    const proceed = await screen.findByRole("link", { name: "Proceed to checkout" });
    expect(proceed).toHaveAttribute("href", "/checkout?address=a1");
  });

  it("shows an error with retry instead of an empty cart when the guest cart fails to load", async () => {
    auth.user = null;
    guestCart.getGuestCart.mockRejectedValue({
      response: { data: { message: "Cart service down" } },
    });
    renderCart();

    expect(await screen.findByText("Cart service down")).toBeInTheDocument();
    expect(screen.queryByText("Your cart is empty")).toBeNull();

    guestCart.getGuestCart.mockResolvedValue([{ product: "p1", variantId: null, quantity: 2 }]);
    api.get.mockResolvedValueOnce({
      data: {
        product: { _id: "p1", name: "Guest Phone", price: 100, mrp: 200, stock: 5, images: [] },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Guest Phone")).toBeInTheDocument();
  });

  it("reports guest cart items that fail to load and lets the shopper retry", async () => {
    auth.user = null;
    guestCart.getGuestCart.mockResolvedValue([
      { product: "p1", variantId: null, quantity: 1 },
      { product: "p2", variantId: null, quantity: 1 },
    ]);
    let failSecond = true;
    api.get.mockImplementation((url) => {
      if (url === "/products/p1") {
        return Promise.resolve({
          data: {
            product: { _id: "p1", name: "Loaded Phone", price: 100, mrp: 200, stock: 5, images: [] },
          },
        });
      }
      if (url === "/products/p2" && failSecond) return Promise.reject(new Error("down"));
      return Promise.resolve({
        data: {
          product: { _id: "p2", name: "Late Phone", price: 50, mrp: 60, stock: 2, images: [] },
        },
      });
    });
    renderCart();

    expect(await screen.findByText("Loaded Phone")).toBeInTheDocument();
    expect(await screen.findByText("Could not load 1 cart item.")).toBeInTheDocument();
    expect(screen.queryByText("Your cart is empty")).toBeNull();

    failSecond = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Late Phone")).toBeInTheDocument();
    expect(screen.queryByText("Could not load 1 cart item.")).toBeNull();
  });

  it("keeps a guest cart line available when the product is not cash-on-delivery eligible", async () => {
    auth.user = null;
    guestCart.getGuestCart.mockResolvedValue([
      { product: "p1", variantId: null, quantity: 1 },
    ]);
    api.get.mockResolvedValueOnce({
      data: {
        product: {
          _id: "p1",
          name: "Guest Phone",
          price: 100,
          mrp: 200,
          stock: 5,
          images: [],
          codEligible: false,
        },
      },
    });
    renderCart();

    expect(await screen.findByText("Guest Phone")).toBeInTheDocument();
    expect(screen.queryByText(/Unavailable/)).toBeNull();
    expect(screen.getByRole("button", { name: "Increase quantity" })).toBeEnabled();
  });

  it("keeps the empty cart copy for a guest cart that really is empty", async () => {
    auth.user = null;
    guestCart.getGuestCart.mockResolvedValue([]);
    renderCart();

    expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("moves focus into the coupon dialog and returns it on Escape", async () => {
    cartApi.listApplicableCoupons.mockResolvedValue({ applicable: [], ineligible: [] });
    renderCart();

    const trigger = await screen.findByRole("button", { name: "View applicable coupons" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Applicable coupons" });
    expect(dialog).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Applicable coupons" })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("wraps the cart line controls below the name on narrow screens", async () => {
    renderCart();

    const name = await screen.findByRole("link", { name: "Galaxy Test" });
    expect(name).toHaveClass("line-clamp-2");
    const controls = name.parentElement.nextElementSibling;
    expect(controls).toHaveClass("w-full", "shrink-0", "lg:w-auto");
    expect(controls.parentElement).toHaveClass("flex-wrap", "lg:flex-nowrap");
  });

  it("does not let an in-flight quote restore a coupon the shopper removed", async () => {
    let resolveQuote;
    const pending = new Promise((resolve) => {
      resolveQuote = resolve;
    });
    cartApi.quoteCoupons
      .mockResolvedValueOnce({
        subtotal: 100,
        totalDiscount: 50,
        discounts: [{ code: "FIRST", discount: 50 }],
        rejected: [],
      })
      .mockImplementationOnce(() => pending);
    renderCart();

    const input = await screen.findByPlaceholderText("e.g. EID50");
    fireEvent.change(input, { target: { value: "first" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/FIRST/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "second" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(cartApi.quoteCoupons).toHaveBeenCalledTimes(2));

    const firstRow = screen.getByText(/FIRST/).closest("div");
    fireEvent.click(firstRow.querySelector("button"));
    expect(screen.queryByText(/FIRST/)).toBeNull();

    resolveQuote({
      subtotal: 100,
      totalDiscount: 30,
      discounts: [{ code: "SECOND", discount: 30 }],
      rejected: [],
    });
    await waitFor(() => expect(screen.queryByText(/SECOND/)).toBeNull());
    expect(screen.getByRole("link", { name: "Proceed to checkout" })).toHaveAttribute(
      "href",
      "/checkout?address=a1",
    );
  });

  it("clears a stale quantity error after the line is removed", async () => {
    cartApi.setQuantity.mockRejectedValueOnce({
      response: { data: { message: "Only 2 left in stock" } },
    });
    renderCart();

    await screen.findByText("Galaxy Test");
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(await screen.findByText("Only 2 left in stock")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
    expect(screen.queryByText("Only 2 left in stock")).toBeNull();
  });

  it("saves a cart line to the wishlist before removing it from the cart", async () => {
    renderCart();

    await screen.findByText("Galaxy Test");
    fireEvent.click(screen.getByRole("button", { name: "Save for later" }));

    await waitFor(() => expect(cartApi.removeFromCart).toHaveBeenCalledWith("p1", null));
    expect(wishlist.toggle).toHaveBeenCalledWith("p1");
    expect(wishlist.toggle.mock.invocationCallOrder[0]).toBeLessThan(
      cartApi.removeFromCart.mock.invocationCallOrder[0],
    );
    expect(toast).toHaveBeenCalledWith("Galaxy Test saved to your wishlist");
    expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
  });

  it("keeps the cart line when adding it to the wishlist fails", async () => {
    wishlist.toggle.mockRejectedValueOnce({
      response: { data: { message: "Wishlist service down" } },
    });
    renderCart();

    await screen.findByText("Galaxy Test");
    fireEvent.click(screen.getByRole("button", { name: "Save for later" }));

    expect(await screen.findByText("Wishlist service down")).toBeInTheDocument();
    expect(cartApi.removeFromCart).not.toHaveBeenCalled();
    expect(screen.getByText("Galaxy Test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save for later" })).not.toBeDisabled();
  });

  it("does not untoggle a product that is already in the wishlist", async () => {
    wishlist.ids = ["p1"];
    renderCart();

    await screen.findByText("Galaxy Test");
    fireEvent.click(screen.getByRole("button", { name: "Save for later" }));

    await waitFor(() => expect(cartApi.removeFromCart).toHaveBeenCalledWith("p1", null));
    expect(wishlist.toggle).not.toHaveBeenCalled();
  });

  it("asks guests to sign in before saving a cart line for later", async () => {
    auth.user = null;
    guestCart.getGuestCart.mockResolvedValue([
      { product: "p1", variantId: null, quantity: 1 },
    ]);
    api.get.mockResolvedValueOnce({
      data: {
        product: { _id: "p1", name: "Guest Phone", price: 100, mrp: 200, stock: 5, images: [] },
      },
    });
    renderCart();

    await screen.findByText("Guest Phone");
    expect(screen.getByRole("link", { name: "Save for later" })).toHaveAttribute(
      "href",
      "/signin?next=/cart",
    );
  });

  it("drops an applied coupon quote when the delivery address changes", async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          addresses: [
            { _id: "a1", name: "Home", city: "Calicut", isDefault: true },
            { _id: "a2", name: "Office", city: "Kochi" },
          ],
        },
      },
    });
    cartApi.quoteCoupons.mockResolvedValue({
      subtotal: 100,
      totalDiscount: 50,
      discounts: [{ code: "FIRST", discount: 50 }],
      rejected: [],
    });
    renderCart();

    const input = await screen.findByPlaceholderText("e.g. EID50");
    fireEvent.change(input, { target: { value: "first" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/FIRST/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Deliver to/), { target: { value: "a2" } });

    expect(screen.queryByText(/FIRST/)).toBeNull();
    expect(screen.getByRole("link", { name: "Proceed to checkout" })).toHaveAttribute(
      "href",
      "/checkout?address=a2",
    );
  });

  it("queues rapid quantity clicks so no increment is lost", async () => {
    let resolveFirst;
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    let resolveSecond;
    const second = new Promise((resolve) => {
      resolveSecond = resolve;
    });
    const line = (quantity) => ({
      productId: "p1",
      name: "Galaxy Test",
      variantId: null,
      quantity,
      lineTotal: 100 * quantity,
      price: 100,
      stock: 5,
      available: true,
    });
    cartApi.setQuantity
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(() => second);
    renderCart();

    await screen.findByText("Galaxy Test");
    const plus = screen.getByRole("button", { name: "Increase quantity" });
    fireEvent.click(plus);
    fireEvent.click(plus);

    await waitFor(() => expect(cartApi.setQuantity).toHaveBeenCalledTimes(1));
    expect(cartApi.setQuantity).toHaveBeenNthCalledWith(1, "p1", 2, null);
    resolveFirst({ items: [line(2)] });

    await waitFor(() => expect(cartApi.setQuantity).toHaveBeenCalledTimes(2));
    expect(cartApi.setQuantity).toHaveBeenNthCalledWith(2, "p1", 3, null);
    resolveSecond({ items: [line(3)] });

    expect(await screen.findByText("3")).toBeInTheDocument();
  });

  it("leaves unavailable guest lines out of the subtotal", async () => {
    auth.user = null;
    guestCart.getGuestCart.mockResolvedValue([
      { product: "p1", variantId: null, quantity: 1 },
      { product: "p2", variantId: null, quantity: 1 },
    ]);
    api.get.mockImplementation((url) =>
      Promise.resolve(
        url === "/products/p1"
          ? {
              data: {
                product: { _id: "p1", name: "Good Phone", price: 100, mrp: 200, stock: 5, images: [] },
              },
            }
          : {
              data: {
                product: { _id: "p2", name: "Gone Phone", price: 500, mrp: 600, stock: 0, images: [] },
              },
            },
      ),
    );
    renderCart();

    await screen.findByText("Gone Phone");
    const subtotalRow = screen.getByText("Subtotal").parentElement;
    expect(subtotalRow.textContent).toContain("100");
    expect(subtotalRow.textContent).not.toContain("600");
  });

  it("serializes quantity clicks across different lines so a slow first write cannot overwrite the second", async () => {
    let resolveFirst;
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    let resolveSecond;
    const second = new Promise((resolve) => {
      resolveSecond = resolve;
    });
    const line = (id, name, quantity) => ({
      productId: id,
      name,
      variantId: null,
      quantity,
      lineTotal: 100 * quantity,
      price: 100,
      stock: 5,
      available: true,
    });
    cartApi.getCart.mockResolvedValue({
      items: [line("p1", "Phone One", 1), line("p2", "Phone Two", 1)],
    });
    cartApi.setQuantity
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(() => second);
    renderCart();

    await screen.findByText("Phone One");
    const plus = screen.getAllByRole("button", { name: "Increase quantity" });
    fireEvent.click(plus[0]);
    fireEvent.click(plus[1]);

    await waitFor(() => expect(cartApi.setQuantity).toHaveBeenCalledTimes(1));
    expect(cartApi.setQuantity).toHaveBeenNthCalledWith(1, "p1", 2, null);
    expect(cartApi.setQuantity).not.toHaveBeenCalledWith("p2", 2, null);

    resolveFirst({ items: [line("p1", "Phone One", 2), line("p2", "Phone Two", 1)] });
    await waitFor(() => expect(cartApi.setQuantity).toHaveBeenCalledTimes(2));
    expect(cartApi.setQuantity).toHaveBeenNthCalledWith(2, "p2", 2, null);

    resolveSecond({ items: [line("p1", "Phone One", 2), line("p2", "Phone Two", 2)] });
    await waitFor(() => expect(screen.getAllByText("2")).toHaveLength(2));
  });
});
