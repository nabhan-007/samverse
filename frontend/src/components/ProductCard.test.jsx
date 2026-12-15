import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import { ShopProvider } from "../context/ShopContext";
import ProductCard from "./ProductCard";

const product = (overrides = {}) => ({
  _id: "p1",
  name: "Galaxy Test",
  categoryName: "Phones",
  images: [{ url: "/uploads/products/a.jpg", publicId: "a" }],
  price: 900,
  mrp: 1000,
  discountPercent: 10,
  stock: 5,
  codEligible: true,
  defaultVariantId: null,
  rating: { average: 4.5, count: 10 },
  ...overrides,
});

const renderCard = (overrides) =>
  render(
    <MemoryRouter>
      <ShopProvider>
        <ProductCard product={product(overrides)} />
      </ShopProvider>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: { data: { items: [] } } });
});

describe("ProductCard", () => {
  it("shows the name, price and struck-through MRP", async () => {
    renderCard();

    expect(await screen.findByText("Galaxy Test")).toBeInTheDocument();
    expect(screen.getByText("₹900")).toBeInTheDocument();
    expect(screen.getByText("₹1,000")).toBeInTheDocument();
  });

  it("disables the button when the product is sold out", async () => {
    renderCard({ stock: 0 });

    expect(await screen.findByRole("button", { name: "Out of stock" })).toBeDisabled();
  });

  it("adds a guest item to the server cart", async () => {
    api.post.mockResolvedValue({ data: { data: { items: [] } } });
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "Add to cart" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/cart/p1",
        { quantity: 1, variantId: null },
        expect.objectContaining({ headers: { "x-cart-session": expect.any(String) } }),
      );
    });
  });

  it("labels the wishlist button for screen readers", async () => {
    renderCard();

    const wish = await screen.findByRole("button", { name: "Add Galaxy Test to wishlist" });
    expect(wish).toHaveAttribute("aria-pressed", "false");
  });

  it("explains a failed cart call instead of failing silently", async () => {
    api.post.mockRejectedValue(new Error("offline"));
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "Add to cart" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Could not update your cart");
  });
});
