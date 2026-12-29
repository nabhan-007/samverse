import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminApi = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("../../api/admin", () => ({ default: adminApi, clearAdmin: vi.fn() }));
vi.mock("../../components/admin/AdminShell", () => ({
  default: ({ children }) => <div>{children}</div>,
}));

import AdminUserDetail from "./AdminUserDetail";

const user = {
  _id: "u1",
  name: "Asha Rao",
  email: "asha@example.com",
  phone: null,
  isBlocked: false,
  provider: "local",
  emailVerified: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockResolvedValue({ data: { user, addresses: [] } });
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/admin/users/u1"]}>
      <Routes>
        <Route path="/admin/users/:id" element={<AdminUserDetail />} />
        <Route path="/admin/users" element={<p>users marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("AdminUserDetail dialog errors", () => {
  it("keeps the dialog open with the error text and leaves the user unchanged", async () => {
    adminApi.patch.mockRejectedValue({ response: { data: { message: "Block exploded" } } });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Block user" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Block this user?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Block user" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Block exploded");
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("closes the dialog after a successful block", async () => {
    adminApi.patch.mockResolvedValue({ data: { success: true } });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Block user" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Block this user?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Block user" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Block this user?" })).toBeNull(),
    );
    expect(screen.getByText("User blocked")).toBeInTheDocument();
  });
});

describe("AdminUserDetail profile validation", () => {
  it("blocks saving a short name or an invalid phone", async () => {
    renderPage();

    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "A" },
    });
    fireEvent.change(screen.getByLabelText("Phone number"), {
      target: { value: "5123456789" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Name must be at least 3 characters")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid 10-digit mobile number")).toBeInTheDocument();
    expect(adminApi.patch).not.toHaveBeenCalled();
  });

  it("saves valid name and phone changes", async () => {
    adminApi.patch.mockResolvedValue({ data: { user: { ...user, name: "Asha Rao K" } } });
    renderPage();

    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "Asha Rao K" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(adminApi.patch).toHaveBeenCalledWith("/admin/users/u1", {
        name: "Asha Rao K",
        phone: "",
      }),
    );
  });
});
