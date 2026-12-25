import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
const shop = vi.hoisted(() => ({
  cartItems: [],
  wishlistIds: [],
  addToCart: vi.fn(),
  changeQuantity: vi.fn(),
  toggleWishlist: vi.fn(),
}));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../api/auth", () => ({ default: () => null }));
vi.mock("../context/ShopContext", () => ({ useShop: () => shop }));
vi.mock("../components/Reviews", () => ({ default: () => null }));

import ProductDetail from "./ProductDetail";

const product = {
  _id: "p1",
  name: "Galaxy Phone",
  description: "A phone",
  price: 100,
  mrp: 120,
  stock: 5,
  images: [],
  variants: [],
  specs: {},
  highlights: [],
  codEligible: true,
  categoryName: "Phones",
  categorySlug: "phones",
  rating: { average: 0, count: 0 },
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/products/p1"]}>
      <Routes>
        <Route path="/products/:id" element={<ProductDetail />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ProductDetail coupons", () => {
  it("shows a coupons load error with Retry and recovers", async () => {
    let couponsDown = true;
    api.get.mockImplementation((url) => {
      if (url === "/products/p1") return Promise.resolve({ data: { product, related: [] } });
      if (url === "/products/coupons") {
        if (couponsDown) {
          return Promise.reject({
            response: { status: 500, data: { message: "Coupons down" } },
          });
        }
        return Promise.resolve({
          data: {
            data: {
              coupons: [
                {
                  code: "SAVE10",
                  type: "percent",
                  value: 10,
                  scope: "all",
                  description: "Ten percent off",
                },
              ],
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected request ${url}`));
    });
    renderPage();

    expect(await screen.findByText("Coupons down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText("Available offers")).toBeNull();

    couponsDown = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("SAVE10")).toBeInTheDocument();
    expect(screen.getByText("Available offers")).toBeInTheDocument();
    expect(screen.queryByText("Coupons down")).toBeNull();
  });
});
