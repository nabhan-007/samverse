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
  api.patch.mockResolvedValue({ data: { data: { items: [] } } });
  api.delete.mockResolvedValue({ data: { data: { items: [] } } });
});

const inCart = (quantity) => {
  api.get.mockResolvedValue({
    data: { data: { items: [{ productId: "p1", variantId: null, quantity }] } },
  });
};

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

  it("sends a multi-option card to the product page instead of a stepper", async () => {
    api.get.mockResolvedValue({
      data: { data: { items: [{ productId: "p1", variantId: "v1", quantity: 2 }] } },
    });
    renderCard({ variantCount: 2, defaultVariantId: "v1" });

    expect(await screen.findByRole("link", { name: "Choose options" })).toHaveAttribute(
      "href",
      "/products/p1",
    );
    expect(screen.queryByRole("button", { name: "Add to cart" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Increase quantity/ })).toBeNull();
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

  it("lets long titles use two lines instead of clipping to one", async () => {
    renderCard({ name: "Galaxy S24 Ultra 5G 256GB Titanium Gray" });

    const title = await screen.findByRole("heading", {
      name: "Galaxy S24 Ultra 5G 256GB Titanium Gray",
    });
    expect(title).toHaveClass("line-clamp-2");
    expect(title).not.toHaveClass("truncate");
  });

  it("keeps badges clear of the wishlist button", async () => {
    renderCard({ homePlacement: "deal" });

    const badge = await screen.findByText("Deal of the Day");
    expect(badge).toHaveClass("max-w-full", "truncate");
    expect(badge.parentElement).toHaveClass("max-w-[calc(100%-4rem)]");
    expect(screen.getByRole("button", { name: "Add Galaxy Test to wishlist" })).toHaveClass(
      "right-2",
      "top-2",
    );
  });

  it("uses dark text on the amber badge and lets the price row wrap", async () => {
    renderCard({ homePlacement: "bestseller" });

    const badge = await screen.findByText("Bestseller");
    expect(badge).toHaveClass("bg-amber-500", "text-ink");
    expect(badge).not.toHaveClass("text-white");
    expect(screen.getByText(/1,000/).parentElement).toHaveClass("flex", "flex-wrap");
  });

  it("shows colour dots and an accessible label for multi-colour variants", async () => {
    renderCard({
      variants: [
        { attributes: { colour: "Titanium Gray", colourHex: "#6B6B6B" } },
        { attributes: { colour: "Titanium Black", colourHex: "#111111" } },
        { attributes: { colour: "Titanium Silverblue", colourHex: "#B8C5D6" } },
        { attributes: { colour: "Titanium Gray", colourHex: "#6B6B6B" } },
      ],
    });

    const swatches = await screen.findByRole("img", {
      name: "Available in 3 colours: Titanium Gray, Titanium Black, Titanium Silverblue",
    });
    const dots = [...swatches.querySelectorAll('span[aria-hidden="true"]')].filter(
      (node) => node.style.backgroundColor,
    );
    expect(dots).toHaveLength(3);
    expect(dots[0]).toHaveStyle({ backgroundColor: "#6b6b6b" });
  });

  it("caps colour dots at five and shows the remaining count", async () => {
    const colours = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];
    renderCard({
      variants: colours.map((colour, index) => ({
        attributes: { colour, colourHex: `#00000${index}` },
      })),
    });

    const swatches = await screen.findByRole("img", {
      name: `Available in 7 colours: ${colours.join(", ")}`,
    });
    const dots = [...swatches.querySelectorAll('span[aria-hidden="true"]')].filter(
      (node) => node.style.backgroundColor,
    );
    expect(dots).toHaveLength(5);
    expect(swatches).toHaveTextContent("+2");
  });

  it("shows a compact stepper with remove at one and a stock cap", async () => {
    inCart(1);
    renderCard({ stock: 3 });

    const remove = await screen.findByRole("button", { name: "Remove Galaxy Test from cart" });
    const plus = screen.getByRole("button", { name: "Increase quantity of Galaxy Test" });
    expect(screen.getByText("in cart")).toBeInTheDocument();
    expect(plus).toBeEnabled();
    expect(remove).toHaveClass("h-full", "w-11");

    fireEvent.click(plus);
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith(
        "/cart/p1",
        { quantity: 2, variantId: null },
        expect.objectContaining({ headers: { "x-cart-session": expect.any(String) } }),
      );
    });

    fireEvent.click(remove);
    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith(
        "/cart/p1",
        expect.objectContaining({ params: { variantId: null } }),
      );
    });
  });

  it("disables the plus button once the stock cap is reached", async () => {
    inCart(3);
    renderCard({ stock: 3 });

    const decrease = await screen.findByRole("button", {
      name: "Decrease quantity of Galaxy Test",
    });
    const plus = screen.getByRole("button", { name: "Increase quantity of Galaxy Test" });
    expect(decrease).toBeEnabled();
    expect(plus).toBeDisabled();
    expect(plus).toHaveAttribute("title", "Max stock reached");
  });

  it("hides colour dots when there are no colour variants", async () => {
    renderCard();

    expect(await screen.findByText("Galaxy Test")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Available in/ })).toBeNull();
  });

  it("skips dots when no colour variant has a valid hex", async () => {
    renderCard({
      variants: [
        { attributes: { colour: "Mystery", colourHex: "red" } },
        { attributes: { colour: "Ghost", colourHex: "" } },
      ],
    });

    expect(await screen.findByText("Galaxy Test")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Available in/ })).toBeNull();
  });
});
