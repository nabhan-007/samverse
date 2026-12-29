import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import VerifyOtp from "./VerifyOtp";

const renderPage = (state = { email: "a@b.co" }) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/verify-otp", state }]}>
      <Routes>
        <Route path="/verify-otp" element={<VerifyOtp />} />
        <Route path="/" element={<p>home marker</p>} />
        <Route path="/checkout" element={<p>checkout marker</p>} />
        <Route path="/signup" element={<p>signup marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("VerifyOtp", () => {
  beforeEach(() => {
    localStorage.clear();
    api.get.mockResolvedValue({ data: {} });
  });

  it("sends a signed-in user home instead of showing the code form again", () => {
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    renderPage();

    expect(screen.getByText("home marker")).toBeInTheDocument();
    expect(screen.queryByLabelText("Digit 1")).toBeNull();
  });

  it("shows the six digit boxes to a signed-out visitor", () => {
    renderPage();

    expect(screen.getByLabelText("Digit 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Digit 6")).toBeInTheDocument();
    expect(screen.queryByText("home marker")).toBeNull();
  });

  it("sends a signed-in visitor to the safe next path", () => {
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan" }));
    renderPage({ email: "a@b.co", next: "/checkout" });

    expect(screen.getByText("checkout marker")).toBeInTheDocument();
  });
});
