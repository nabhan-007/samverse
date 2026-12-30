import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { API_BASE, assetUrl } from "./axios";

const onRejected = axiosMock.instance.interceptors.response.use.mock.calls[0][1];

const failRequest = () => {
  const error = { response: { status: 401 }, config: { url: "/user/orders", headers: {} } };
  return error;
};

const stubWindow = (pathname, search = "") => {
  const replace = vi.fn();
  vi.stubGlobal("window", {
    location: { pathname, search, replace },
    dispatchEvent: vi.fn(),
  });
  return replace;
};

beforeEach(() => {
  localStorage.clear();
  axiosMock.instance.mockReset();
  axiosMock.post.mockReset();
  window.history.replaceState({}, "", "/signin");
});

afterEach(() => {
  vi.unstubAllGlobals();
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

  it("does not redirect a public page when renewal is rejected with 401", async () => {
    const replace = stubWindow("/");
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    const error = failRequest();
    axiosMock.post.mockRejectedValueOnce({ response: { status: 401 } });

    await expect(onRejected(error)).rejects.toBe(error);
    expect(localStorage.getItem("user")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("redirects to sign-in when renewal fails on a protected page", async () => {
    const replace = stubWindow("/orders");
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    const error = failRequest();
    axiosMock.post.mockRejectedValueOnce({ response: { status: 401 } });

    await expect(onRejected(error)).rejects.toBe(error);
    expect(localStorage.getItem("user")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/signin?next=%2Forders");
  });

  it("keeps the protected path and query in the sign-in next parameter", async () => {
    const replace = stubWindow("/checkout", "?codes=EID&address=a1");
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    const error = failRequest();
    axiosMock.post.mockRejectedValueOnce({ response: { status: 401 } });

    await expect(onRejected(error)).rejects.toBe(error);
    expect(replace).toHaveBeenCalledWith(
      `/signin?next=${encodeURIComponent("/checkout?codes=EID&address=a1")}`,
    );
  });

  it("does not redirect product pages or admin pages", async () => {
    for (const pathname of ["/products/abc", "/admin/dashboard", "/signin"]) {
      vi.unstubAllGlobals();
      const replace = stubWindow(pathname);
      localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
      const error = failRequest();
      axiosMock.post.mockRejectedValueOnce({ response: { status: 401 } });

      await expect(onRejected(error)).rejects.toBe(error);
      expect(localStorage.getItem("user")).toBeNull();
      expect(replace).not.toHaveBeenCalled();
    }
    vi.unstubAllGlobals();
  });
});

describe("blocked account responses", () => {
  it("matches the ACCOUNT_BLOCKED code instead of the message text", async () => {
    const replace = stubWindow("/");
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    const error = {
      response: {
        status: 403,
        data: { code: "ACCOUNT_BLOCKED", message: "Different copy" },
      },
      config: { url: "/user/profile", headers: {} },
    };

    await expect(onRejected(error)).rejects.toBe(error);
    expect(localStorage.getItem("user")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/signin?blocked=1");
  });

  it("sends blocked renewals to the blocked sign-in page from public and protected pages", async () => {
    for (const pathname of ["/", "/orders"]) {
      vi.unstubAllGlobals();
      const replace = stubWindow(pathname);
      localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
      const error = failRequest();
      axiosMock.post.mockRejectedValueOnce({
        response: { status: 403, data: { code: "ACCOUNT_BLOCKED", message: "Account blocked" } },
      });

      await expect(onRejected(error)).rejects.toBe(error);
      expect(localStorage.getItem("user")).toBeNull();
      expect(replace).toHaveBeenCalledWith("/signin?blocked=1");
    }
    vi.unstubAllGlobals();
  });
});

describe("assetUrl", () => {
  it("passes through absolute URLs, blob previews and raster data URLs", () => {
    for (const path of [
      "https://cdn.example/a.jpg",
      "http://cdn.example/a.jpg",
      "blob:http://localhost/blob-1",
      "data:image/png;base64,AAAA",
      "DATA:IMAGE/JPEG;base64,AAAA",
    ]) {
      expect(assetUrl(path)).toBe(path);
    }
  });

  it("prefixes relative uploads and never passes through svg or non-image data URLs", () => {
    expect(assetUrl(null)).toBeNull();
    expect(assetUrl("/uploads/a.jpg")).toBe(`${API_BASE}/uploads/a.jpg`);
    expect(assetUrl("data:image/svg+xml;base64,AAAA")).toBe(
      `${API_BASE}data:image/svg+xml;base64,AAAA`,
    );
    expect(assetUrl("data:text/html,<script>")).toBe(`${API_BASE}data:text/html,<script>`);
  });
});
