import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import EditProfile from "./EditProfile";

const profile = {
  _id: "u1",
  name: "Nabhan",
  email: "a@b.co",
  phone: "9876543210",
  emailVerified: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/profile/edit"]}>
      <Routes>
        <Route path="/profile/edit" element={<EditProfile />} />
        <Route path="/profile" element={<p>profile marker</p>} />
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

describe("EditProfile", () => {
  it("keeps the session and shows Retry on a server failure", async () => {
    api.get.mockRejectedValueOnce({
      response: { status: 500, data: { message: "Profile service down" } },
    });
    renderPage();

    expect(await screen.findByText("Profile service down")).toBeInTheDocument();
    expect(localStorage.getItem("user")).not.toBeNull();
    expect(screen.queryByText("signin marker")).toBeNull();

    api.get.mockResolvedValueOnce({ data: { data: profile } });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByLabelText("Full name")).toHaveValue("Nabhan");
    expect(screen.queryByText("Profile service down")).toBeNull();
  });

  it("signs out and redirects when the profile request is unauthorized", async () => {
    api.get.mockRejectedValueOnce({ response: { status: 401 } });
    renderPage();

    expect(await screen.findByText("signin marker")).toBeInTheDocument();
    expect(localStorage.getItem("user")).toBeNull();
  });

  it("blocks saving a short name or an invalid phone", async () => {
    api.get.mockResolvedValueOnce({ data: { data: profile } });
    renderPage();

    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "Al" },
    });
    fireEvent.change(screen.getByLabelText("Phone number"), {
      target: { value: "5123456789" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Profile Changes" }));

    expect(await screen.findByText("Name must be at least 3 characters")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid 10-digit mobile number")).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it("saves once the name and phone are valid", async () => {
    api.get.mockResolvedValueOnce({ data: { data: profile } });
    api.put.mockResolvedValueOnce({ data: { data: { ...profile, name: "Nabhan K" } } });
    renderPage();

    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "Nabhan K" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Profile Changes" }));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith("/user/profile", {
        name: "Nabhan K",
        phone: "9876543210",
      }),
    );
  });

  it("asks before discarding unsaved profile edits from Cancel", async () => {
    api.get.mockResolvedValueOnce({ data: { data: profile } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage();

    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "Nabhan K" },
    });
    fireEvent.click(screen.getByRole("link", { name: "Cancel" }));

    expect(confirm).toHaveBeenCalledWith("Discard your unsaved changes?");
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("link", { name: "Cancel" }));
    expect(await screen.findByText("profile marker")).toBeInTheDocument();
    confirm.mockRestore();
  });

  it("leaves Cancel unguarded when nothing changed", async () => {
    api.get.mockResolvedValueOnce({ data: { data: profile } });
    const confirm = vi.spyOn(window, "confirm");
    renderPage();

    await screen.findByLabelText("Full name");
    fireEvent.click(screen.getByRole("link", { name: "Cancel" }));

    expect(confirm).not.toHaveBeenCalled();
    expect(await screen.findByText("profile marker")).toBeInTheDocument();
    confirm.mockRestore();
  });
});
