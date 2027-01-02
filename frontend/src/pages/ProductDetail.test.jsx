import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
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
vi.mock("../utils/toast", () => ({ toast }));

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
        <Route path="/products" element={<div>Product listing</div>} />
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

  it("lists coupon codes without Copy buttons and states the single-coupon rule", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/products/p1") return Promise.resolve({ data: { product, related: [] } });
      if (url === "/products/coupons")
        return Promise.resolve({
          data: {
            data: {
              coupons: [
                { code: "SAVE10", type: "percent", value: 10, scope: "all", description: "Ten percent off" },
                { code: "FLAT500", type: "flat", value: 500, scope: "all", description: "Flat discount" },
              ],
            },
          },
        });
      return Promise.reject(new Error(`Unexpected request ${url}`));
    });
    renderPage();

    expect(await screen.findByText("SAVE10")).toBeInTheDocument();
    expect(screen.getByText("FLAT500")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Copy/i })).toBeNull();
    expect(
      screen.getByText("Use 1 coupon per order — coupons cannot be stacked."),
    ).toBeInTheDocument();
  });

  it("keeps the image navigation buttons outside the zoom button", async () => {
    const withImages = {
      ...product,
      images: [
        { url: "/one.jpg", publicId: "one" },
        { url: "/two.jpg", publicId: "two" },
      ],
    };
    api.get.mockImplementation((url) => {
      if (url === "/products/p1") return Promise.resolve({ data: { product: withImages, related: [] } });
      if (url === "/products/coupons") return Promise.resolve({ data: { data: { coupons: [] } } });
      return Promise.reject(new Error(`Unexpected request ${url}`));
    });
    renderPage();

    const zoom = await screen.findByRole("button", { name: "Zoom in: Galaxy Phone" });
    const next = screen.getByRole("button", { name: "Next image" });
    expect(zoom.contains(next)).toBe(false);

    fireEvent.click(next);
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom in: Galaxy Phone" })).toBeInTheDocument();

    fireEvent.click(zoom);
    expect(screen.getByRole("button", { name: "Zoom out: Galaxy Phone" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("uses the singular for a single rating", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/products/p1")
        return Promise.resolve({ data: { product: { ...product, rating: { average: 4, count: 1 } }, related: [] } });
      if (url === "/products/coupons") return Promise.resolve({ data: { data: { coupons: [] } } });
      return Promise.reject(new Error(`Unexpected request ${url}`));
    });
    renderPage();

    expect(await screen.findByText("1 rating")).toBeInTheDocument();
    expect(screen.queryByText("1 ratings")).toBeNull();
  });
});

const variant = (
  id,
  { colour = "", colourHex = "", storage = "", price = 100, mrp = 120, stock = 5, images = [], isDefault = false } = {},
) => ({
  _id: id,
  attributes: { storage, colour, colourHex },
  label: [storage, colour].filter(Boolean).join(" / ") || "Default",
  price,
  mrp,
  stock,
  images,
  isDefault,
  status: "active",
});

const mockProduct = (mock) => {
  api.get.mockImplementation((url) => {
    if (url === "/products/p1") return Promise.resolve({ data: { product: mock, related: [] } });
    if (url === "/products/coupons") return Promise.resolve({ data: { data: { coupons: [] } } });
    return Promise.reject(new Error(`Unexpected request ${url}`));
  });
};

describe("ProductDetail variant selectors", () => {
  const colourProduct = {
    ...product,
    stock: 9,
    variants: [
      variant("grey-256", {
        colour: "Titanium Gray",
        colourHex: "#6B6B6B",
        storage: "256GB",
        price: 75000,
        mrp: 85000,
        stock: 0,
        isDefault: true,
        images: [{ url: "/grey-256.jpg", publicId: "grey-256" }],
      }),
      variant("silver-256", {
        colour: "Titanium Silverblue",
        colourHex: "#B8C5D6",
        storage: "256GB",
        price: 80000,
        mrp: 90000,
        stock: 3,
        images: [{ url: "/silver-256.jpg", publicId: "silver-256" }],
      }),
      variant("grey-512", {
        colour: "Titanium Gray",
        colourHex: "#6B6B6B",
        storage: "512GB",
        price: 90000,
        mrp: 100000,
        stock: 4,
        images: [
          { url: "/grey-512-a.jpg", publicId: "grey-512-a" },
          { url: "/grey-512-b.jpg", publicId: "grey-512-b" },
        ],
      }),
      variant("silver-512", {
        colour: "Titanium Silverblue",
        colourHex: "#B8C5D6",
        storage: "512GB",
        price: 95000,
        mrp: 105000,
        stock: 2,
        images: [{ url: "/silver-512.jpg", publicId: "silver-512" }],
      }),
    ],
  };

  it("renders colour and storage selectors and updates price, stock, gallery and headings", async () => {
    mockProduct(colourProduct);
    renderPage();

    const colourGroup = await screen.findByRole("group", { name: "Colour" });
    const storageGroup = screen.getByRole("group", { name: "Storage" });
    expect(within(colourGroup).getByText("Colour").parentElement).toHaveTextContent("Titanium Silverblue");
    expect(within(storageGroup).getByText("Storage").parentElement).toHaveTextContent("256GB");

    const gray = within(colourGroup).getByRole("button", { name: "Titanium Gray" });
    const silver = within(colourGroup).getByRole("button", { name: "Titanium Silverblue" });
    expect(gray).toHaveAttribute("aria-pressed", "false");
    expect(gray).toHaveAttribute("title", "Titanium Gray");
    expect(silver).toHaveAttribute("aria-pressed", "true");

    expect(screen.getByText("₹80,000")).toBeInTheDocument();
    expect(screen.getByText("Only 3 left in stock")).toBeInTheDocument();
    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/silver-256.jpg");
    expect(screen.getByText("1 / 1")).toBeInTheDocument();
    expect(within(storageGroup).getByRole("button", { name: "256GB" })).toHaveAttribute("aria-pressed", "true");
    expect(within(storageGroup).getByRole("button", { name: "512GB" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(gray);

    expect(gray).toHaveAttribute("aria-pressed", "true");
    expect(silver).toHaveAttribute("aria-pressed", "false");
    expect(within(colourGroup).getByText("Colour").parentElement).toHaveTextContent("Titanium Gray");
    expect(within(storageGroup).getByText("Storage").parentElement).toHaveTextContent("512GB");
    expect(screen.getByText("₹90,000")).toBeInTheDocument();
    expect(screen.getByText("Only 4 left in stock")).toBeInTheDocument();
    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/grey-512-a.jpg");
    expect(screen.getByText("1 / 2")).toBeInTheDocument();

    const soldOutCombo = within(storageGroup).getByRole("button", { name: "256GB (sold out)" });
    expect(soldOutCombo).toBeDisabled();
    expect(soldOutCombo).toHaveClass("line-through");
    expect(within(storageGroup).getByRole("button", { name: "512GB" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/grey-512-b.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in: Galaxy Phone" }));
    expect(screen.getByRole("button", { name: "Zoom out: Galaxy Phone" })).toBeInTheDocument();

    fireEvent.click(silver);

    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/silver-512.jpg");
    expect(screen.getByText("1 / 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom in: Galaxy Phone" })).toBeInTheDocument();
    expect(screen.getByText("₹95,000")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left in stock")).toBeInTheDocument();
    expect(within(storageGroup).getByRole("button", { name: "512GB" })).toHaveAttribute("aria-pressed", "true");
    expect(within(storageGroup).getByRole("button", { name: "512GB" })).toBeEnabled();
    expect(within(storageGroup).getByRole("button", { name: "256GB" })).toBeEnabled();
  });

  it("shows a sold-out colour but lets the shopper switch back to an in-stock colour", async () => {
    mockProduct({
      ...product,
      stock: 3,
      variants: [
        variant("black-256", {
          colour: "Phantom Black",
          colourHex: "#000000",
          storage: "256GB",
          price: 70000,
          mrp: 80000,
          stock: 0,
          images: [{ url: "/black-256.jpg", publicId: "black-256" }],
        }),
        variant("blue-256", {
          colour: "Ocean Blue",
          colourHex: "#1E3A8A",
          storage: "256GB",
          price: 75000,
          mrp: 85000,
          stock: 2,
          isDefault: true,
          images: [{ url: "/blue-256.jpg", publicId: "blue-256" }],
        }),
        variant("black-512", {
          colour: "Phantom Black",
          colourHex: "#000000",
          storage: "512GB",
          price: 80000,
          mrp: 90000,
          stock: 0,
        }),
        variant("blue-512", {
          colour: "Ocean Blue",
          colourHex: "#1E3A8A",
          storage: "512GB",
          price: 85000,
          mrp: 95000,
          stock: 1,
        }),
      ],
    });
    renderPage();

    const colourGroup = await screen.findByRole("group", { name: "Colour" });
    const storageGroup = screen.getByRole("group", { name: "Storage" });
    const black = within(colourGroup).getByRole("button", { name: "Phantom Black (sold out)" });
    const blue = within(colourGroup).getByRole("button", { name: "Ocean Blue" });
    expect(black).toBeEnabled();
    expect(black).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(black);

    expect(black).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("₹70,000")).toBeInTheDocument();
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Currently unavailable" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add to cart" })).toBeNull();
    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/black-256.jpg");
    expect(within(storageGroup).getByRole("button", { name: "256GB (sold out)" })).toBeDisabled();
    expect(within(storageGroup).getByRole("button", { name: "512GB (sold out)" })).toBeDisabled();

    fireEvent.click(blue);

    expect(blue).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("₹75,000")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left in stock")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeEnabled();
    expect(screen.queryByText("Out of stock")).toBeNull();
  });

  it("hides the colour group for a single-colour product but shows storage", async () => {
    mockProduct({
      ...product,
      variants: [
        variant("silver-256", {
          colour: "Titanium Silverblue",
          colourHex: "#B8C5D6",
          storage: "256GB",
          price: 1200,
          mrp: 1400,
          stock: 2,
          isDefault: true,
        }),
        variant("silver-512", {
          colour: "Titanium Silverblue",
          colourHex: "#B8C5D6",
          storage: "512GB",
          price: 1600,
          mrp: 1800,
          stock: 1,
        }),
      ],
    });
    renderPage();

    const storageGroup = await screen.findByRole("group", { name: "Storage" });
    expect(screen.queryByRole("group", { name: "Colour" })).toBeNull();
    expect(within(storageGroup).getByText("Storage").parentElement).toHaveTextContent("256GB");
    expect(screen.getByText("₹1,200")).toBeInTheDocument();

    fireEvent.click(within(storageGroup).getByRole("button", { name: "512GB" }));

    expect(screen.getByText("₹1,600")).toBeInTheDocument();
    expect(screen.getByText("Only 1 left in stock")).toBeInTheDocument();
    expect(within(storageGroup).getByText("Storage").parentElement).toHaveTextContent("512GB");
  });

  it("disables storages that do not exist for the selected colour", async () => {
    mockProduct({
      ...product,
      variants: [
        variant("black-128", {
          colour: "Black",
          colourHex: "#111111",
          storage: "128GB",
          price: 699,
          mrp: 799,
          stock: 2,
          isDefault: true,
        }),
        variant("blue-256", {
          colour: "Blue",
          colourHex: "#1E3A8A",
          storage: "256GB",
          price: 799,
          mrp: 899,
          stock: 2,
        }),
      ],
    });
    renderPage();

    const colourGroup = await screen.findByRole("group", { name: "Colour" });
    const storageGroup = screen.getByRole("group", { name: "Storage" });
    expect(within(storageGroup).getByRole("button", { name: "256GB (unavailable)" })).toBeDisabled();
    expect(within(storageGroup).getByRole("button", { name: "128GB" })).toBeEnabled();

    fireEvent.click(within(colourGroup).getByRole("button", { name: "Blue" }));

    expect(within(storageGroup).getByRole("button", { name: "128GB (unavailable)" })).toBeDisabled();
    expect(within(storageGroup).getByRole("button", { name: "256GB" })).toHaveAttribute("aria-pressed", "true");
    expect(within(storageGroup).getByRole("button", { name: "256GB" })).toBeEnabled();
    expect(within(storageGroup).getByText("Storage").parentElement).toHaveTextContent("256GB");
    expect(screen.getByText("₹799")).toBeInTheDocument();
  });

  it("shows only the selected colour's images instead of padding with other colours", async () => {
    mockProduct({
      ...product,
      images: [
        { url: "/one.jpg", publicId: "one" },
        { url: "/two.jpg", publicId: "two" },
        { url: "/three.jpg", publicId: "three" },
      ],
      variants: [
        variant("graphite", {
          colour: "Graphite",
          isDefault: true,
          images: [
            { url: "/one.jpg", publicId: "one" },
            { url: "/two.jpg", publicId: "two" },
          ],
        }),
      ],
    });
    renderPage();

    expect(await screen.findByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/one.jpg");
    expect(screen.getByRole("group", { name: "Product images" }).querySelectorAll("img")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/two.jpg");
  });

  it("falls back to product images when the selected colour has none", async () => {
    mockProduct({
      ...product,
      images: [{ url: "/one.jpg", publicId: "one" }],
      variants: [variant("graphite", { colour: "Graphite", isDefault: true, images: [] })],
    });
    renderPage();

    expect(await screen.findByText("1 / 1")).toBeInTheDocument();
    expect(screen.getByAltText("Galaxy Phone")).toHaveAttribute("src", "/one.jpg");
  });

  it("prioritises the main image for LCP and keeps thumbnails lazy", async () => {
    mockProduct({
      ...product,
      images: [
        { url: "/one.jpg", publicId: "one" },
        { url: "/two.jpg", publicId: "two" },
      ],
    });
    renderPage();

    const main = await screen.findByAltText("Galaxy Phone");
    expect(main).toHaveAttribute("loading", "eager");
    expect(main).toHaveAttribute("fetchpriority", "high");
    const thumbs = screen.getByRole("group", { name: "Product images" }).querySelectorAll("img");
    expect(thumbs).toHaveLength(2);
    thumbs.forEach((thumb) => expect(thumb).toHaveAttribute("loading", "lazy"));
  });

  it("shows a mobile quick-purchase bar after the inline actions scroll off and hides the inline row", async () => {
    const originalMatchMedia = window.matchMedia;
    const originalIO = window.IntersectionObserver;
    let notify;
    window.matchMedia = vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    window.IntersectionObserver = class {
      constructor(callback) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    };
    try {
      mockProduct(product);
      renderPage();

      const inline = await screen.findByRole("button", { name: "Add to cart" });
      expect(screen.queryByRole("region", { name: "Quick purchase" })).toBeNull();
      expect(document.querySelector("[inert]")).toBeNull();
      expect(inline).not.toBeNull();

      act(() => {
        notify([{ isIntersecting: false, boundingClientRect: { top: -120 } }]);
      });

      const region = screen.getByRole("region", { name: "Quick purchase" });
      expect(within(region).getByText("Galaxy Phone")).toBeInTheDocument();
      expect(within(region).getByText("₹100")).toBeInTheDocument();
      expect(document.querySelector("[inert]")).toHaveAttribute("aria-hidden", "true");

      fireEvent.click(within(region).getByRole("button", { name: "Add to cart" }));
      await waitFor(() => expect(shop.addToCart).toHaveBeenCalled());

      act(() => {
        notify([{ isIntersecting: true, boundingClientRect: { top: 120 } }]);
      });
      expect(screen.queryByRole("region", { name: "Quick purchase" })).toBeNull();
      expect(document.querySelector("[inert]")).toBeNull();
    } finally {
      window.matchMedia = originalMatchMedia;
      window.IntersectionObserver = originalIO;
    }
  });

  it("keeps legacy anonymous variants selectable without colour or storage groups", async () => {
    mockProduct({
      ...product,
      variants: [
        { ...variant("legacy-a", { price: 500, mrp: 600, stock: 3, isDefault: true }), label: "Standard" },
        { ...variant("legacy-b", { price: 800, mrp: 900, stock: 2 }), label: "Plus" },
      ],
    });
    renderPage();

    const optionGroup = await screen.findByRole("group", { name: "Option" });
    expect(screen.queryByRole("group", { name: "Colour" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Storage" })).toBeNull();
    expect(screen.getByText("₹500")).toBeInTheDocument();

    fireEvent.click(within(optionGroup).getByRole("button", { name: "Plus" }));

    expect(screen.getByText("₹800")).toBeInTheDocument();
    expect(within(optionGroup).getByRole("button", { name: "Plus" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("ProductDetail unavailable products", () => {
  const blocked = {
    response: {
      status: 409,
      data: { code: "PRODUCT_UNAVAILABLE", message: "Galaxy Phone is not available" },
    },
  };

  it("redirects to the listing with a message when the product is blocked on load", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/products/p1") return Promise.reject(blocked);
      if (url === "/products/coupons") return Promise.resolve({ data: { data: { coupons: [] } } });
      return Promise.reject(new Error(`Unexpected request ${url}`));
    });
    renderPage();

    expect(await screen.findByText("Product listing")).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith("Galaxy Phone is not available");
  });

  it("redirects to the listing when adding a product that became blocked fails", async () => {
    mockProduct(product);
    // Cart endpoints answer 404 with the same PRODUCT_UNAVAILABLE code as the detail page.
    shop.addToCart.mockRejectedValueOnce({
      response: {
        status: 404,
        data: { code: "PRODUCT_UNAVAILABLE", message: "This product is not available" },
      },
    });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Add to cart" }));

    expect(await screen.findByText("Product listing")).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith("This product is not available");
  });
});
