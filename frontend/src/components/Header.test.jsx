import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const auth = vi.hoisted(() => ({ user: null }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../api/auth", () => ({ default: () => auth.user, clearAuth: vi.fn() }));
vi.mock("../context/ShopContext", () => ({
  useShop: () => ({ cartCount: 1, wishlistCount: 2 }),
}));

import Header from "./Header";

const renderHeader = () =>
  render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  auth.user = null;
  api.get.mockResolvedValue({ data: { data: { categories: [] } } });
});

describe("Header", () => {
  it("gives the mobile header actions 44px hit areas", async () => {
    renderHeader();

    expect(screen.getByRole("button", { name: "Search" })).toHaveClass("h-11", "w-11");
    expect(await screen.findByRole("link", { name: "Wishlist, 2 items" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("link", { name: "Cart, 1 item" })).toHaveClass("h-11", "w-11");
  });

  it("hides the wordmark below 375px so the header fits 320px", () => {
    renderHeader();

    expect(screen.getByRole("link", { name: "Samverse" })).toHaveClass("shrink-0");
    expect(screen.getByText("Samverse")).toHaveClass("hidden", "min-[375px]:inline");
  });

  it("closes the pincode popover on Escape and returns focus to its trigger", () => {
    renderHeader();

    const trigger = screen.getByRole("button", { name: /Deliver to/i });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByLabelText("Your pincode")).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByLabelText("Your pincode")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("renders and saves a pincode even when storage throws", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    const removeItem = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    try {
      renderHeader();

      const trigger = screen.getByRole("button", { name: /Deliver to/i });
      expect(trigger).toHaveTextContent("Set pincode");

      fireEvent.click(trigger);
      fireEvent.change(screen.getByLabelText("Your pincode"), { target: { value: "673001" } });
      fireEvent.click(screen.getByRole("button", { name: "Save pincode" }));
      expect(trigger).toHaveTextContent("673001");

      fireEvent.click(trigger);
      fireEvent.click(screen.getByRole("button", { name: "Clear saved pincode" }));
      expect(trigger).toHaveTextContent("Set pincode");
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
      removeItem.mockRestore();
    }
  });
});
