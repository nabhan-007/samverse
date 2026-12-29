import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
const auth = vi.hoisted(() => ({ setAuth: vi.fn(), getUser: vi.fn(() => null) }));
const cart = vi.hoisted(() => ({ mergeGuestCart: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api }));
vi.mock("../api/auth", () => auth);
vi.mock("../api/cart", () => cart);

import AuthCallback from "./AuthCallback";

beforeEach(() => {
  vi.clearAllMocks();
  auth.getUser.mockReturnValue(null);
  cart.mergeGuestCart.mockResolvedValue(undefined);
  api.post.mockResolvedValue({
    data: { token: "access-token", user: { _id: "u1", name: "Asha" } },
  });
});

describe("AuthCallback", () => {
  it("exchanges a one-time code only once under StrictMode double effects", async () => {
    render(
      <MemoryRouter initialEntries={["/auth/callback?code=one-time"]}>
        <Routes>
          <Route
            path="/auth/callback"
            element={
              <StrictMode>
                <AuthCallback />
              </StrictMode>
            }
          />
          <Route path="/" element={<p>Home marker</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Home marker")).toBeInTheDocument();
    await waitFor(() =>
      expect(auth.setAuth).toHaveBeenCalledWith("access-token", { _id: "u1", name: "Asha" }),
    );
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith("/user/auth/oauth/exchange", { code: "one-time" });
  });

  it("navigates to a safe next path after exchange", async () => {
    render(
      <MemoryRouter initialEntries={["/auth/callback?code=one-time&next=%2Fcheckout"]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/checkout" element={<p>Checkout marker</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Checkout marker")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/user/auth/oauth/exchange", {
      code: "one-time",
    });
  });

  it("shows a provider error without calling the exchange", async () => {
    render(
      <MemoryRouter initialEntries={["/auth/callback?error=expired"]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("expired")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});
