import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
const addToCart = vi.hoisted(() => vi.fn());

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../context/ShopContext", () => ({ useShop: () => ({ addToCart }) }));

import { resetHomeCache } from "../api/home";
import Home from "./Home";

const deal = (overrides = {}) => ({
  _id: "d1",
  name: "Galaxy Deal",
  description: "Today's offer",
  price: 100,
  mrp: 200,
  stock: 5,
  images: [],
  variantCount: 1,
  dealEndsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  ...overrides,
});

const homeData = (dealData, hero = null) => ({
  hero,
  featured: [],
  bestsellers: [],
  deal: dealData,
  categories: [],
});

const renderHome = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  resetHomeCache();
  vi.clearAllMocks();
  addToCart.mockResolvedValue(undefined);
});

describe("Home deal", () => {
  it("asks for an option choice on a multi-option deal instead of adding the default", async () => {
    api.get.mockResolvedValue({ data: homeData(deal({ variantCount: 2 })) });
    renderHome();

    expect(await screen.findByText("Galaxy Deal")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose options" })).toHaveAttribute(
      "href",
      "/products/d1",
    );
    expect(screen.queryByRole("button", { name: "Add to cart" })).toBeNull();
    expect(addToCart).not.toHaveBeenCalled();
  });

  it("keeps one-click add for a single-option deal", async () => {
    api.get.mockResolvedValue({ data: homeData(deal()) });
    renderHome();

    fireEvent.click(await screen.findByRole("button", { name: "Add to cart" }));

    await waitFor(() =>
      expect(addToCart).toHaveBeenCalledWith(expect.objectContaining({ _id: "d1" }), 1),
    );
    expect(screen.queryByRole("link", { name: "Choose options" })).toBeNull();
  });

  it("uses the third product image as the hero image", async () => {
    const hero = {
      _id: "h1",
      name: "Galaxy S25 Ultra",
      description: "Flagship",
      price: 129999,
      mrp: 149999,
      images: [{ url: "/one.jpg" }, { url: "/two.jpg" }, { url: "/three.jpg" }],
    };
    api.get.mockResolvedValue({ data: homeData(null, hero) });
    renderHome();

    expect(await screen.findByAltText("Galaxy S25 Ultra")).toHaveAttribute("src", "/three.jpg");
  });

  it("shows a retryable alert when the home request fails", async () => {
    api.get.mockRejectedValueOnce({
      response: { status: 500, data: { message: "Home down" } },
    });
    renderHome();

    expect(await screen.findByRole("alert")).toHaveTextContent("Home down");
    expect(screen.getByRole("link", { name: "Browse all products" })).toHaveAttribute(
      "href",
      "/products",
    );

    api.get.mockResolvedValueOnce({ data: homeData(deal()) });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Galaxy Deal")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
