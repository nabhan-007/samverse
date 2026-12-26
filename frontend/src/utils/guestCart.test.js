import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("../api/axios", () => ({ default: api }));

const { addGuestItem, clearGuestCart, getGuestCart, getSessionId, guestCartCount } = await import("./guestCart");

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe("getSessionId", () => {
  it("creates one id and reuses it", () => {
    const first = getSessionId();
    expect(first).toBeTruthy();
    expect(getSessionId()).toBe(first);
    expect(localStorage.getItem("cartSessionId")).toBe(first);
  });

  it("creates a fresh id after the guest cart is cleared", () => {
    const first = getSessionId();
    clearGuestCart();
    expect(localStorage.getItem("cartSessionId")).toBe(null);
    expect(getSessionId()).not.toBe(first);
  });
});

describe("getGuestCart", () => {
  it("maps server rows to the local cart shape", async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          items: [
            { productId: "p1", variantId: "v1", quantity: 2 },
            { productId: "p2", variantId: null, quantity: 1 },
          ],
        },
      },
    });

    await expect(getGuestCart()).resolves.toEqual([
      { product: "p1", variantId: "v1", quantity: 2 },
      { product: "p2", variantId: null, quantity: 1 },
    ]);
  });

  it("sends the session id as a header", async () => {
    api.get.mockResolvedValue({ data: { data: { items: [] } } });
    const sessionId = getSessionId();

    await getGuestCart();

    expect(api.get).toHaveBeenCalledWith("/cart", {
      headers: { "x-cart-session": sessionId },
    });
  });

  it("rejects when the request fails instead of pretending the cart is empty", async () => {
    api.get.mockRejectedValue(new Error("offline"));
    await expect(getGuestCart()).rejects.toThrow("offline");
  });
});

describe("guestCartCount", () => {
  it("sums the quantities", async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          items: [
            { productId: "p1", quantity: 3 },
            { productId: "p2", quantity: 2 },
          ],
        },
      },
    });

    await expect(guestCartCount()).resolves.toBe(5);
  });
});

describe("addGuestItem", () => {
  it("posts one unit with the chosen variant and returns the items", async () => {
    api.post.mockResolvedValue({ data: { data: { items: [{ productId: "p1", quantity: 1 }] } } });

    await expect(addGuestItem({ _id: "p1" }, "v1")).resolves.toEqual([
      { productId: "p1", quantity: 1 },
    ]);
    expect(api.post).toHaveBeenCalledWith(
      "/cart/p1",
      { quantity: 1, variantId: "v1" },
      { headers: { "x-cart-session": expect.any(String) } },
    );
  });

  it("posts the requested quantity instead of always adding one", async () => {
    api.post.mockResolvedValue({ data: { data: { items: [] } } });

    await addGuestItem({ _id: "p1" }, "v1", 3);

    expect(api.post).toHaveBeenCalledWith(
      "/cart/p1",
      { quantity: 3, variantId: "v1" },
      { headers: { "x-cart-session": expect.any(String) } },
    );
  });
});
