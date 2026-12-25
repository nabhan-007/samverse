import { fireEvent, render, screen } from "@testing-library/react";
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
});
