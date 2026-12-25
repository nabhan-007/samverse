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
const authUser = vi.hoisted(() => ({ _id: "u1", name: "Test" }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../api/cart", () => cartApi);
vi.mock("../api/auth", () => ({ default: () => authUser }));
vi.mock("../context/ShopContext", () => ({ useShop: () => ({ refreshCart }) }));
vi.mock("../utils/toast", () => ({ toast: vi.fn() }));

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

  it("carries the chosen delivery address to checkout", async () => {
    renderCart();

    const proceed = await screen.findByRole("link", { name: "Proceed to checkout" });
    expect(proceed).toHaveAttribute("href", "/checkout?address=a1");
  });
});
