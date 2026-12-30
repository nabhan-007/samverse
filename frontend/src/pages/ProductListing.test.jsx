import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../components/ProductCard", () => ({
  default: ({ product }) => <div>{product.name}</div>,
}));

import ProductListing from "./ProductListing";

const product = { _id: "p1", name: "Galaxy Phone", price: 100, mrp: 120, images: [] };

const listing = (overrides = {}) => ({
  products: [product],
  categories: [{ _id: "c1", name: "Phones", slug: "phones" }],
  facets: {},
  pagination: { total: 1, page: 1, totalPages: 1 },
  ...overrides,
});

const failure = {
  response: { status: 500, data: { message: "Products down" } },
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/products"]}>
      <ProductListing />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ProductListing", () => {
  it("shows one error with Retry on a first-load failure, without count or empty copy", async () => {
    api.get.mockRejectedValueOnce(failure);
    renderPage();

    expect(await screen.findByText("Products down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText(/products? available/)).toBeNull();
    expect(screen.queryByText(/No products match/)).toBeNull();

    api.get.mockResolvedValueOnce({ data: listing() });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Galaxy Phone")).toBeInTheDocument();
    expect(screen.getByText("1 product available")).toBeInTheDocument();
    expect(screen.queryByText("Products down")).toBeNull();
  });

  it("does not show stale products as matches when a new query fails", async () => {
    api.get.mockResolvedValueOnce({ data: listing() });
    renderPage();

    await screen.findByText("Galaxy Phone");
    api.get.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button", { name: "Phones" }));

    expect(await screen.findByText("Products down")).toBeInTheDocument();
    expect(screen.queryByText("Galaxy Phone")).toBeNull();
    expect(screen.queryByText(/product available/)).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows the no-match copy only for a successful empty result", async () => {
    api.get.mockResolvedValueOnce({
      data: listing({ products: [], pagination: { total: 0, page: 1, totalPages: 1 } }),
    });
    renderPage();

    expect(await screen.findByText("No products match these filters")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("labels the product grid with an h2 between the h1 and card headings", async () => {
    api.get.mockResolvedValueOnce({ data: listing() });
    renderPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Products" })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading").map((h) => h.tagName);
    expect(headings.indexOf("H2")).toBeGreaterThan(headings.indexOf("H1"));
  });

  it("uses the active category as the H1 and breadcrumb", async () => {
    api.get.mockResolvedValueOnce({ data: listing() });
    render(
      <MemoryRouter initialEntries={["/products?category=phones"]}>
        <ProductListing />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Phones" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(nav).getByText("Phones")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Remove Phones" })).toBeInTheDocument();
  });

  it("keeps mobile filter changes in a draft until Apply, locks scroll and restores focus", async () => {
    api.get.mockResolvedValue({ data: listing() });
    renderPage();
    await screen.findByText("Galaxy Phone");
    expect(api.get).toHaveBeenCalledTimes(1);

    const trigger = screen.getByRole("button", { name: /^Filters/ });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Filters" });
    expect(screen.getByRole("button", { name: "Close filters" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(within(dialog).getByRole("button", { name: "Phones" }));
    expect(api.get).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(api.get.mock.calls.at(-1)[1].params.category).toBe("phones");
    expect(screen.queryByRole("dialog", { name: "Filters" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(trigger).toHaveFocus();
  });

  it("traps focus inside the mobile filter drawer and closes it on Escape", async () => {
    api.get.mockResolvedValue({ data: listing() });
    renderPage();
    await screen.findByText("Galaxy Phone");

    const trigger = screen.getByRole("button", { name: /^Filters/ });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Filters" });
    const close = within(dialog).getByRole("button", { name: "Close filters" });
    const apply = within(dialog).getByRole("button", { name: "Apply" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(apply).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Filters" })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("closes the mobile filter drawer when the viewport becomes desktop", async () => {
    const originalMatchMedia = window.matchMedia;
    let onChange;
    let mediaQuery;
    window.matchMedia = vi.fn(() => {
      mediaQuery = {
        matches: false,
        addEventListener: (_, callback) => {
          onChange = callback;
        },
        removeEventListener: vi.fn(),
      };
      return mediaQuery;
    });
    try {
      api.get.mockResolvedValue({ data: listing() });
      renderPage();
      await screen.findByText("Galaxy Phone");

      fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
      expect(screen.getByRole("dialog", { name: "Filters" })).toBeInTheDocument();

      mediaQuery.matches = true;
      act(() => onChange());
      expect(screen.queryByRole("dialog", { name: "Filters" })).toBeNull();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("clears all filters from the mobile drawer", async () => {
    api.get.mockResolvedValue({ data: listing() });
    render(
      <MemoryRouter initialEntries={["/products?category=phones"]}>
        <ProductListing />
      </MemoryRouter>,
    );
    await screen.findByText("Galaxy Phone");

    fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    const dialog = screen.getByRole("dialog", { name: "Filters" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear" }));

    await waitFor(() => expect(api.get.mock.calls.at(-1)[1].params.category).toBe(""));
    expect(screen.queryByRole("dialog", { name: "Filters" })).toBeNull();
  });

  it("offers Clear filters on an empty filtered result", async () => {
    api.get.mockResolvedValueOnce({
      data: listing({ products: [], pagination: { total: 0, page: 1, totalPages: 1 } }),
    });
    render(
      <MemoryRouter initialEntries={["/products?search=zzz"]}>
        <ProductListing />
      </MemoryRouter>,
    );

    expect(await screen.findByText('No products match "zzz"')).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: 'Search results for "zzz"' })).toBeInTheDocument();

    api.get.mockResolvedValueOnce({ data: listing() });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(await screen.findByRole("heading", { level: 1, name: "All products" })).toBeInTheDocument();
  });
});
