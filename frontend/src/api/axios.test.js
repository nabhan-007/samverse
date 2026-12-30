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

import "./axios";

const onRejected = axiosMock.instance.interceptors.response.use.mock.calls[0][1];

const failRequest = () => {
  const error = { response: { status: 401 }, config: { url: "/user/orders", headers: {} } };
  return error;
};

beforeEach(() => {
  localStorage.clear();
  axiosMock.instance.mockReset();
  axiosMock.post.mockReset();
  window.history.replaceState({}, "", "/signin");
});

describe("shopper session renewal failures", () => {
  it("keeps the session marker when renewal fails with a server or network error", async () => {
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    const error = failRequest();
    axiosMock.post.mockRejectedValueOnce({ response: { status: 500 } });

    await expect(onRejected(error)).rejects.toBe(error);
    expect(localStorage.getItem("user")).not.toBeNull();
  });

  it("clears the session when renewal is rejected with 401", async () => {
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    const error = failRequest();
    axiosMock.post.mockRejectedValueOnce({ response: { status: 401 } });

    await expect(onRejected(error)).rejects.toBe(error);
    expect(localStorage.getItem("user")).toBeNull();
  });
});