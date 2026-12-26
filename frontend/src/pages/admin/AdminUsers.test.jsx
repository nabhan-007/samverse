import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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

import AdminUsers from "./AdminUsers";

const user = {
  _id: "u1",
  name: "Asha Rao",
  email: "asha@example.com",
  phone: null,
  isBlocked: false,
  createdAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockResolvedValue({
    data: { users: [user], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } },
  });
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminUsers />
    </MemoryRouter>,
  );

describe("AdminUsers dialog errors", () => {
  it("keeps the dialog open with the failure reason and leaves the user unchanged", async () => {
    adminApi.delete.mockRejectedValue({ response: { data: { message: "Delete blocked" } } });
    renderPage();

    await screen.findAllByText("Asha Rao");
    const deleteButtons = await screen.findAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteButtons[0]);
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this user?" });
    fireEvent.click(screen.getByRole("button", { name: "Delete user" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Delete blocked");
    expect(dialog).toBeInTheDocument();
    expect(screen.getAllByText("Asha Rao").length).toBeGreaterThan(0);
  });

  it("closes the dialog after a successful delete", async () => {
    adminApi.delete.mockResolvedValue({ data: { success: true } });
    renderPage();

    await screen.findAllByText("Asha Rao");
    const deleteButtons = await screen.findAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteButtons[0]);
    await screen.findByRole("alertdialog", { name: "Delete this user?" });
    fireEvent.click(screen.getByRole("button", { name: "Delete user" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Delete this user?" })).toBeNull(),
    );
    expect(screen.getByText("Asha Rao was deleted")).toBeInTheDocument();
  });
});
