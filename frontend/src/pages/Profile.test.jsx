import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import Profile from "./Profile";

const profile = {
  _id: "u1",
  name: "Nabhan",
  email: "a@b.co",
  phone: "9876543210",
  avatar: "",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const address = {
  _id: "a1",
  label: "Home",
  name: "Nabhan",
  phone: "9876543210",
  address: "1 Road",
  city: "Calicut",
  state: "Kerala",
  pin: "673001",
  isDefault: true,
};

const failure = (message) => ({
  response: { status: 500, data: { message } },
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/profile"]}>
      <Routes>
        <Route path="/profile" element={<Profile />} />
        <Route path="/signin" element={<p>signin marker</p>} />
        <Route path="/" element={<p>home marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Nabhan", email: "a@b.co" }));
  vi.clearAllMocks();
});

describe("Profile", () => {
  it("keeps the session on a server failure and recovers with Retry", async () => {
    let down = true;
    api.get.mockImplementation((url) => {
      if (down) return Promise.reject(failure(url === "/user/profile" ? "Profile down" : "Addresses down"));
      if (url === "/user/profile") return Promise.resolve({ data: { data: profile } });
      return Promise.resolve({ data: { data: [address] } });
    });
    renderPage();

    expect(await screen.findByText("Profile down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(localStorage.getItem("user")).not.toBeNull();
    expect(screen.queryByText("signin marker")).toBeNull();

    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("heading", { name: "Nabhan" })).toBeInTheDocument();
    expect(await screen.findByText(/1 saved/)).toBeInTheDocument();
    expect(screen.getByText(/1 Road, Calicut/)).toBeInTheDocument();
    expect(screen.queryByText("Profile down")).toBeNull();
  });

  it("keeps the profile page when only the address list fails", async () => {
    let addressesDown = true;
    api.get.mockImplementation((url) => {
      if (url === "/user/profile") return Promise.resolve({ data: { data: profile } });
      if (addressesDown) return Promise.reject(failure("Addresses down"));
      return Promise.resolve({ data: { data: [address] } });
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Nabhan" })).toBeInTheDocument();
    expect(await screen.findByText("Addresses down")).toBeInTheDocument();
    expect(screen.getByText("Addresses could not be loaded")).toBeInTheDocument();
    expect(screen.queryByText(/No addresses yet/)).toBeNull();
    expect(localStorage.getItem("user")).not.toBeNull();

    addressesDown = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText(/1 Road, Calicut/)).toBeInTheDocument();
    expect(screen.queryByText("Addresses down")).toBeNull();
  });

  it("signs out when retrying the address list fails unauthorized", async () => {
    let retry = false;
    api.get.mockImplementation((url) => {
      if (url === "/user/profile") {
        if (retry) return Promise.reject({ response: { status: 401 } });
        return Promise.resolve({ data: { data: profile } });
      }
      if (retry) return Promise.reject({ response: { status: 401 } });
      return Promise.reject(failure("Addresses down"));
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Nabhan" })).toBeInTheDocument();
    expect(await screen.findByText("Addresses down")).toBeInTheDocument();
    retry = true;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("signin marker")).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem("user")).toBeNull());
  });

  it("signs out and redirects only when the profile request is unauthorized", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/user/profile") return Promise.reject({ response: { status: 401 } });
      return Promise.resolve({ data: { data: [] } });
    });
    renderPage();

    expect(await screen.findByText("signin marker")).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem("user")).toBeNull());
  });
});
