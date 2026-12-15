import { beforeEach, describe, expect, it, vi } from "vitest";

const loadAuth = async () => {
  vi.resetModules();
  return import("./auth");
};

beforeEach(() => {
  localStorage.clear();
});

describe("auth storage", () => {
  it("removes the token copy older builds left in localStorage", async () => {
    localStorage.setItem("token", "stale-access-token");

    await loadAuth();

    expect(localStorage.getItem("token")).toBe(null);
  });

  it("keeps the access token in memory and the user as the session marker", async () => {
    const auth = await loadAuth();

    auth.setAuth("access-token", { _id: "u1", name: "Nabhan" });

    expect(auth.getToken()).toBe("access-token");
    expect(localStorage.getItem("token")).toBe(null);
    expect(JSON.parse(localStorage.getItem("user"))).toEqual({ _id: "u1", name: "Nabhan" });
  });

  it("clears the user and the token on sign out", async () => {
    const auth = await loadAuth();
    auth.setAuth("access-token", { _id: "u1" });

    auth.clearAuth();

    expect(auth.getToken()).toBe(null);
    expect(localStorage.getItem("user")).toBe(null);
  });

  it("notifies listeners when the session changes", async () => {
    const auth = await loadAuth();
    const listener = vi.fn();
    window.addEventListener("samverse-auth", listener);

    auth.setAuth("access-token", { _id: "u1" });
    auth.clearAuth();

    window.removeEventListener("samverse-auth", listener);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("returns null for a corrupted stored user", async () => {
    const auth = await loadAuth();
    localStorage.setItem("user", "{not-json");

    expect(auth.getUser()).toBe(null);
  });
});
