import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("./axios", () => ({ default: api }));

import { getHome, resetHomeCache } from "./home";

beforeEach(() => {
  resetHomeCache();
  vi.clearAllMocks();
});

describe("getHome", () => {
  it("shares one request across concurrent callers and reuses the result", async () => {
    api.get.mockResolvedValue({ data: { hero: null } });

    const [first, second, third] = await Promise.all([getHome(), getHome(), getHome()]);
    const again = await getHome();

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith("/products/home");
    expect(first).toBe(second);
    expect(first).toBe(third);
    expect(again).toBe(first);
  });

  it("clears the cache on failure so the next call retries", async () => {
    api.get
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ data: { hero: null } });

    await expect(getHome()).rejects.toThrow("offline");
    await expect(getHome()).resolves.toEqual({ data: { hero: null } });
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});
