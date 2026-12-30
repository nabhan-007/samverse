import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ user: null }));
const cartApi = vi.hoisted(() => ({
  getCart: vi.fn(),
  addToCart: vi.fn(),
  setQuantity: vi.fn(),
  removeFromCart: vi.fn(),
  getWishlist: vi.fn(),
  toggleWishlist: vi.fn(),
}));
const guest = vi.hoisted(() => ({
  getGuestCart: vi.fn(),
  addGuestItem: vi.fn(),
  setGuestQuantity: vi.fn(),
  removeGuestItem: vi.fn(),
}));

vi.mock("../api/auth", () => ({ default: () => auth.user }));
vi.mock("../api/cart", () => cartApi);
vi.mock("../utils/guestCart", () => guest);

import { ShopProvider, useShop } from "./ShopContext";

function Probe() {
  const { cartCount, refreshCart, addToCart } = useShop();
  return (
    <div>
      <span data-testid="count">{cartCount}</span>
      <button type="button" onClick={() => refreshCart()}>
        Refresh cart
      </button>
      <button type="button" onClick={() => addToCart({ _id: "p1" }, 3, "v1")}>
        Add three
      </button>
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = null;
  guest.getGuestCart.mockReset();
  cartApi.getWishlist.mockReset();
});

describe("ShopContext", () => {
  it("keeps the previous badge count when a guest cart refresh fails", async () => {
    guest.getGuestCart
      .mockResolvedValueOnce([{ product: "p1", variantId: null, quantity: 2 }])
      .mockRejectedValueOnce(new Error("down"));
    render(
      <ShopProvider>
        <Probe />
      </ShopProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("count")).toHaveTextContent("2"));
    fireEvent.click(screen.getByRole("button", { name: "Refresh cart" }));
    await waitFor(() => expect(guest.getGuestCart).toHaveBeenCalledTimes(2));
    await act(async () => {});

    expect(screen.getByTestId("count")).toHaveTextContent("2");
  });

  it("forwards the quantity and variant when a guest adds to the cart", async () => {
    guest.getGuestCart.mockResolvedValue([]);
    guest.addGuestItem.mockResolvedValue([]);
    render(
      <ShopProvider>
        <Probe />
      </ShopProvider>,
    );

    await waitFor(() => expect(guest.getGuestCart).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Add three" }));

    await waitFor(() =>
      expect(guest.addGuestItem).toHaveBeenCalledWith({ _id: "p1" }, "v1", 3),
    );
  });
});
