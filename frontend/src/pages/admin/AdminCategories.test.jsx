import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

import AdminCategories from "./AdminCategories";

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockResolvedValue({
    data: {
      categories: [
        {
          _id: "c1",
          name: "Phones",
          slug: "phones",
          productCount: 2,
          createdAt: "2026-01-01T00:00:00.000Z",
          isSystem: false,
          status: "active",
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    },
  });
});

describe("AdminCategories form dialog", () => {
  it("takes focus, closes on Escape and returns focus to the edit trigger", async () => {
    render(<AdminCategories />);

    const editButtons = await screen.findAllByRole("button", { name: "Edit" });
    editButtons[0].focus();
    fireEvent.click(editButtons[0]);

    const dialog = await screen.findByRole("dialog", { name: "Edit category" });
    expect(dialog).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Edit category" })).toBeNull();
    expect(editButtons[0]).toHaveFocus();
  });

  it("shows a failed category action inside the still-open confirm dialog", async () => {
    adminApi.patch.mockRejectedValue({ response: { data: { message: "Block failed" } } });
    render(<AdminCategories />);

    const blockButtons = await screen.findAllByRole("button", { name: "Block" });
    fireEvent.click(blockButtons[0]);
    const dialog = await screen.findByRole("alertdialog", { name: "Block this category?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Block category" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Block failed");
    expect(dialog).toBeInTheDocument();
    expect(screen.getAllByText("Phones").length).toBeGreaterThan(0);
  });

  it("shows a failed save inside the open category form", async () => {
    adminApi.patch.mockRejectedValue({ response: { data: { message: "Could not save category" } } });
    render(<AdminCategories />);

    const editButtons = await screen.findAllByRole("button", { name: "Edit" });
    fireEvent.click(editButtons[0]);
    const dialog = await screen.findByRole("dialog", { name: "Edit category" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save category" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not save category");
    expect(dialog).toBeInTheDocument();
  });

  it("closes the dialog after a successful category action", async () => {
    adminApi.patch.mockResolvedValue({ data: { success: true } });
    render(<AdminCategories />);

    const blockButtons = await screen.findAllByRole("button", { name: "Block" });
    fireEvent.click(blockButtons[0]);
    const dialog = await screen.findByRole("alertdialog", { name: "Block this category?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Block category" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Block this category?" })).toBeNull(),
    );
    expect(
      screen.getByText("Phones is blocked and hidden from the storefront"),
    ).toBeInTheDocument();
  });
});
