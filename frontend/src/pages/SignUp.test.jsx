import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import SignUp from "./SignUp";

const renderPage = (path = "/signup") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/signup" element={<SignUp />} />
        <Route path="/verify-otp" element={<p>verify marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.post.mockResolvedValue({ data: { data: { expiresIn: 600 } } });
});

describe("SignUp", () => {
  it("shows the Figma copy, fields, placeholders and Google-only SSO", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Create Account" })).toBeInTheDocument();
    expect(screen.getByText("Join Samverse")).toBeInTheDocument();
    for (const label of [
      "Full Name",
      "Email",
      "Phone Number",
      "Password",
      "Confirm Password",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByPlaceholderText("e.g. Rahul Sharma")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("name@example.com")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("98765 43210")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sign up with Google/i })).toBeInTheDocument();
    expect(screen.queryByText(/facebook/i)).toBeNull();
  });

  it("keeps next on the Google and sign-in links", () => {
    renderPage("/signup?next=%2Fcheckout");

    expect(
      screen.getByRole("link", { name: /Sign up with Google/i }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/\/user\/auth\/google\?next=%2Fcheckout$/),
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/signin?next=%2Fcheckout",
    );
  });

  it("registers and moves to the OTP page with the next path", async () => {
    renderPage("/signup?next=%2Fcheckout");

    fireEvent.change(screen.getByLabelText("Full Name"), {
      target: { value: "Rahul Sharma" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "rahul@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Phone Number"), {
      target: { value: "9876543210" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret@123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "Secret@123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/user/auth/register",
        expect.objectContaining({ email: "rahul@example.com" }),
      ),
    );
    expect(await screen.findByText("verify marker")).toBeInTheDocument();
  });

  it("resolves a referral link and sends it with the registration", async () => {
    api.get.mockResolvedValue({
      data: { data: { code: "REF-AB12", title: "Friend gift", value: 250 } },
    });
    renderPage("/signup?ref=abc123token");

    expect(await screen.findByText("Friend gift")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/user/auth/referral/abc123token");

    fireEvent.change(screen.getByLabelText("Full Name"), {
      target: { value: "Rahul Sharma" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "rahul@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Phone Number"), {
      target: { value: "9876543210" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret@123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "Secret@123" },
    });
    expect(screen.getByLabelText("Referral code")).toHaveValue("abc123token");
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/user/auth/register",
        expect.objectContaining({ referral: "abc123token" }),
      ),
    );
  });

  it("warns when a referral link or typed code is not active", async () => {
    api.get.mockRejectedValue({
      response: { data: { message: "This referral code is not active right now" } },
    });
    renderPage("/signup?ref=EXPIRED");

    expect(
      await screen.findByText("This referral code is not active right now"),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Referral code"), {
      target: { value: "MANUAL99" },
    });
    expect(await screen.findByText("This referral code is not active right now", undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/user/auth/referral/MANUAL99");
  });
});
