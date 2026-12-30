import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cartApi = vi.hoisted(() => ({
  getWishlist: vi.fn(),
  removeFromWishlist: vi.fn(),
}));
const addToCart = vi.hoisted(() => vi.fn());
const refreshWishlist = vi.hoisted(() => vi.fn());
const authUser = vi.hoisted(() => ({ _id: "u1", name: "Test" }));

vi.mock("../api/axios", () => ({ assetUrl: (path) => path }));
vi.mock("../api/cart", () => cartApi);
vi.mock("../api/auth", () => ({ default: () => authUser }));
vi.mock("../context/ShopContext", () => ({ useShop: () => ({ addToCart, refreshWishlist }) }));

import Wishlist from "./Wishlist";

const items = [
  {
    productId: "p1",
    name: "Galaxy Multi",
    image: null,
    price: 100,
    mrp: 200,
    stock: 5,
    variantCount: 2,
  },
  {
    productId: "p2",
    name: "Galaxy Single",
    image: null,
    price: 50,
    mrp: 100,
    stock: 3,
    variantCount: 1,
  },
];

const renderWishlist = () =>
  render(
    <MemoryRouter>
      <Wishlist />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  cartApi.getWishlist.mockResolvedValue({ items });
  cartApi.removeFromWishlist.mockResolvedValue({ saved: false });
  addToCart.mockResolvedValue(undefined);
  refreshWishlist.mockResolvedValue(undefined);
});

describe("Wishlist", () => {
  it("links multi-option items to the product page instead of adding the default", async () => {
    renderWishlist();

    expect(await screen.findByText("Galaxy Multi")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose options" })).toHaveAttribute(
      "href",
      "/products/p1",
    );
    expect(screen.getAllByRole("button", { name: "Move to cart" })).toHaveLength(1);
  });

  it("keeps the move-to-cart flow for a single-option item", async () => {
    renderWishlist();

    await screen.findByText("Galaxy Single");
    fireEvent.click(screen.getByRole("button", { name: "Move to cart" }));

    await waitFor(() => expect(addToCart).toHaveBeenCalledWith({ _id: "p2" }, 1));
    await waitFor(() => expect(cartApi.removeFromWishlist).toHaveBeenCalledWith("p2"));
  });

  it("shows a retryable error instead of the empty state when loading fails", async () => {
    cartApi.getWishlist.mockRejectedValueOnce({
      response: { status: 500, data: { message: "Wishlist down" } },
    });
    renderWishlist();

    expect(await screen.findByRole("alert")).toHaveTextContent("Wishlist down");
    expect(screen.queryByText("Nothing saved yet")).toBeNull();

    cartApi.getWishlist.mockResolvedValueOnce({ items });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Galaxy Multi")).toBeInTheDocument();
    expect(screen.queryByText("Wishlist down")).toBeNull();
  });
});
