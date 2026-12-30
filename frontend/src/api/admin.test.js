import { beforeEach, describe, expect, it, vi } from "vitest";

const axiosMock = vi.hoisted(() => {
  const instance = vi.fn();
  instance.interceptors = {
    request: { use: vi.fn() },
    response: { use: vi.fn() },
  };
  return { instance, create: vi.fn(() => instance), post: vi.fn() };
});

vi.mock("axios", () => ({
  default: { create: axiosMock.create, post: axiosMock.post },
}));
vi.mock("./axios", () => ({ API_BASE: "http://api.test" }));

import { getAdminToken, getAdminUser, setAdmin } from "./admin";

const onRejected = axiosMock.instance.interceptors.response.use.mock.calls[0][1];

const failRequest = () => {
  const error = { response: { status: 401 }, config: { url: "/admin/orders", headers: {} } };
  return error;
};

beforeEach(() => {
  localStorage.clear();
  axiosMock.instance.mockReset();
  axiosMock.post.mockReset();
  window.history.replaceState({}, "", "/admin/login");
});

describe("getAdminUser", () => {
  it("reads the stored admin marker", () => {
    expect(getAdminUser()).toBeNull();
    localStorage.setItem("adminUser", JSON.stringify({ name: "Admin" }));
    expect(getAdminUser()).toEqual({ name: "Admin" });
  });

  it("treats corrupt or non-object admin storage as signed out", () => {
    localStorage.setItem("adminUser", "{not-json");
    expect(getAdminUser()).toBeNull();

    localStorage.setItem("adminUser", "\"admin\"");
    expect(getAdminUser()).toBeNull();
  });

  it("clears the in-memory token when another tab changes the admin session", () => {
    setAdmin("admin-token", { name: "Admin" });
    const event = new Event("storage");
    event.key = "adminUser";
    event.newValue = null;
    window.dispatchEvent(event);
    expect(getAdminToken()).toBeNull();
  });

  it("clears the in-memory token when another tab calls localStorage.clear()", () => {
    setAdmin("admin-token", { name: "Admin" });
    const event = new Event("storage");
    event.key = null;
    window.dispatchEvent(event);
    expect(getAdminToken()).toBeNull();
  });
});

describe("admin session renewal failures", () => {
  it("keeps the admin marker when renewal fails with a server or network error", async () => {
    localStorage.setItem("adminUser", JSON.stringify({ name: "Admin" }));
    const error = failRequest();
    axiosMock.post.mockRejectedValueOnce({ response: { status: 500 } });

    await expect(onRejected(error)).rejects.toBe(error);
    expect(localStorage.getItem("adminUser")).not.toBeNull();
  });

  it("clears the admin marker when renewal is rejected with 401", async () => {
    localStorage.setItem("adminUser", JSON.stringify({ name: "Admin" }));
    const error = failRequest();
    axiosMock.post.mockRejectedValueOnce({ response: { status: 401 } });

    await expect(onRejected(error)).rejects.toBe(error);
    expect(localStorage.getItem("adminUser")).toBeNull();
  });
});