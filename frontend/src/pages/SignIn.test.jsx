import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
const auth = vi.hoisted(() => ({ setAuth: vi.fn() }));
const cart = vi.hoisted(() => ({ mergeGuestCart: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));
vi.mock("../api/auth", () => auth);
vi.mock("../api/cart", () => cart);

import SignIn from "./SignIn";

const renderPage = (path = "/signin") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <SignIn />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: {} });
  api.post.mockResolvedValue({ data: { token: "t", user: { _id: "u1" } } });
  cart.mergeGuestCart.mockResolvedValue();
});

describe("SignIn validation", () => {
  it("blocks a submit with an invalid email and an empty password", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "not-an-email" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("signs in and merges the guest cart when the fields are valid", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "nabhan@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret@123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/user/auth/login", {
        email: "nabhan@example.com",
        password: "Secret@123",
        remember: false,
      }),
    );
    expect(auth.setAuth).toHaveBeenCalledWith("t", { _id: "u1" });
    expect(cart.mergeGuestCart).toHaveBeenCalled();
  });

  it("sends remember me when the checkbox is ticked", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "nabhan@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret@123" },
    });
    fireEvent.click(screen.getByLabelText("Remember me"));
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/user/auth/login", {
        email: "nabhan@example.com",
        password: "Secret@123",
        remember: true,
      }),
    );
  });

  it("keeps a safe next path on the Google and sign-up links", () => {
    renderPage("/signin?next=%2Fcheckout");
    expect(
      screen.getByRole("link", { name: /Sign in with Google/i }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/\/user\/auth\/google\?next=%2Fcheckout$/),
    );
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute(
      "href",
      "/signup?next=%2Fcheckout",
    );
  });
});
