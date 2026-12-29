import { act, fireEvent, render, screen } from "@testing-library/react";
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
    vi.useFakeTimers();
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
      act(() => {
        vi.advanceTimersByTime(900);
      });

      fireEvent.click(trigger);
      fireEvent.click(screen.getByRole("button", { name: "Clear saved pincode" }));
      expect(trigger).toHaveTextContent("Set pincode");
    } finally {
      vi.useRealTimers();
      getItem.mockRestore();
      setItem.mockRestore();
      removeItem.mockRestore();
    }
  });

  it("explains why an empty or partial pincode cannot be saved", () => {
    renderHeader();
    fireEvent.click(screen.getByRole("button", { name: /Deliver to/i }));
    const input = screen.getByLabelText("Your pincode");
    const save = screen.getByRole("button", { name: "Save pincode" });

    fireEvent.click(save);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your 6-digit pincode.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "header-pin-feedback");

    fireEvent.change(input, { target: { value: "67308" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(save);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter all 6 digits.");
  });

  it("closes the account menu on Escape and returns focus to its trigger", async () => {
    auth.user = { _id: "u1", name: "Nabhan", email: "nabhan@example.com" };
    api.get.mockResolvedValue({ data: { data: { categories: [], addresses: [] } } });
    renderHeader();

    const trigger = await screen.findByRole("button", { name: "Account menu for Nabhan" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("hides decorative header icons from assistive tech", () => {
    renderHeader();

    expect(screen.getByRole("link", { name: "Wishlist, 2 items" }).querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(screen.getByRole("link", { name: "Cart, 1 item" }).querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("strips non-digits, rejects a leading zero and confirms a valid pincode", () => {
    vi.useFakeTimers();
    try {
      renderHeader();
      const trigger = screen.getByRole("button", { name: /Deliver to/i });
      fireEvent.click(trigger);
      const input = screen.getByLabelText("Your pincode");

      fireEvent.change(input, { target: { value: "67a30" } });
      expect(input).toHaveValue("6730");
      expect(screen.getByText("Digits only.")).toBeInTheDocument();

      fireEvent.change(input, { target: { value: "073001" } });
      fireEvent.click(screen.getByRole("button", { name: "Save pincode" }));
      expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid 6-digit pincode.");

      fireEvent.change(input, { target: { value: "673087" } });
      fireEvent.click(screen.getByRole("button", { name: "Save pincode" }));
      expect(trigger).toHaveTextContent("673087");
      expect(screen.getByRole("button", { name: "Saved" })).toBeDisabled();
      expect(screen.getByRole("dialog", { name: "Delivery pincode" })).toHaveTextContent(
        "Delivering to 673087",
      );

      act(() => {
        vi.advanceTimersByTime(900);
      });
      expect(screen.queryByLabelText("Your pincode")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
