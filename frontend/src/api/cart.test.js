import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("./axios", () => ({ default: api }));

import { mergeGuestCart } from "./cart";
import { setToastListener } from "../utils/toast";

const guestCartResponse = (items) => ({ data: { data: { items } } });
const guestLine = { productId: "p1", variantId: null, quantity: 1 };

let toasts;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  toasts = [];
  setToastListener((entry) => toasts.push(entry.message));
  localStorage.setItem("cartSessionId", "sess-1");
});

describe("mergeGuestCart", () => {
  it("clears the guest session when the server reports guestRemaining 0", async () => {
    api.get.mockResolvedValue(guestCartResponse([guestLine]));
    api.post.mockResolvedValue({ data: { data: { guestRemaining: 0, skipped: [] } } });

    const merged = await mergeGuestCart();

    expect(merged.guestRemaining).toBe(0);
    expect(localStorage.getItem("cartSessionId")).toBe(null);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual([]);
  });

  it("keeps the guest session when the server reports lines remaining", async () => {
    api.get.mockResolvedValue(guestCartResponse([guestLine]));
    api.post.mockResolvedValue({ data: { data: { guestRemaining: 1, skipped: [] } } });

    const merged = await mergeGuestCart();

    expect(merged.guestRemaining).toBe(1);
    expect(localStorage.getItem("cartSessionId")).toBe("sess-1");
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual([]);
  });

  it("re-checks the guest cart for older responses and clears only when empty", async () => {
    api.get
      .mockResolvedValueOnce(guestCartResponse([guestLine]))
      .mockResolvedValueOnce(guestCartResponse([]));
    api.post.mockResolvedValue({ data: { data: { skipped: [] } } });

    await mergeGuestCart();

    expect(api.get).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("cartSessionId")).toBe(null);
  });

  it("keeps the guest session for older responses when lines remain or the re-check fails", async () => {
    api.get
      .mockResolvedValueOnce(guestCartResponse([guestLine]))
      .mockResolvedValueOnce(guestCartResponse([guestLine]));
    api.post.mockResolvedValue({ data: { data: { skipped: [] } } });

    await mergeGuestCart();
    expect(localStorage.getItem("cartSessionId")).toBe("sess-1");

    localStorage.setItem("cartSessionId", "sess-1");
    api.get
      .mockResolvedValueOnce(guestCartResponse([guestLine]))
      .mockRejectedValueOnce(new Error("offline"));

    await mergeGuestCart();
    expect(localStorage.getItem("cartSessionId")).toBe("sess-1");
  });

  it("keeps the guest session and points to signing out/in again when the merge fails", async () => {
    api.get.mockResolvedValue(guestCartResponse([guestLine]));
    api.post.mockRejectedValue(new Error("offline"));

    await expect(mergeGuestCart()).resolves.toBe(null);

    expect(localStorage.getItem("cartSessionId")).toBe("sess-1");
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toMatch(/guest items are saved/i);
    expect(toasts[0]).toMatch(/sign out and sign in again/i);
    expect(toasts[0]).not.toMatch(/cart page/i);
  });

  it("still reports skipped items after a partial merge", async () => {
    api.get.mockResolvedValue(guestCartResponse([guestLine]));
    api.post.mockResolvedValue({
      data: {
        data: {
          guestRemaining: 0,
          skipped: [{ productId: "p1", reason: "Out of stock" }],
        },
      },
    });

    await mergeGuestCart();

    expect(toasts).toEqual(["1 guest cart item(s) could not be added. Out of stock"]);
    expect(localStorage.getItem("cartSessionId")).toBe(null);
  });
});
