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

import AdminProducts from "./AdminProducts";

const product = {
  _id: "p1",
  name: "Galaxy S",
  images: [],
  category: "c1",
  categoryName: "Phones",
  price: 900,
  mrp: 1000,
  stock: 5,
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockImplementation((url) => {
    if (url === "/admin/categories") {
      return Promise.resolve({ data: { categories: [{ _id: "c1", name: "Phones" }] } });
    }
    return Promise.resolve({
      data: {
        products: [product],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
        dealNames: [],
        lowStock: [],
      },
    });
  });
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminProducts />
    </MemoryRouter>,
  );

describe("AdminProducts dialog errors", () => {
  it("shows the delete failure inside the open dialog and keeps the product", async () => {
    adminApi.delete.mockRejectedValue({ response: { data: { message: "Delete refused" } } });
    renderPage();

    await screen.findAllByText("Galaxy S");
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this product?" });
    fireEvent.click(screen.getByRole("button", { name: "Delete product" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Delete refused");
    expect(dialog).toBeInTheDocument();
    expect(screen.getAllByText("Galaxy S").length).toBeGreaterThan(0);
  });

  it("closes the dialog after a successful delete", async () => {
    adminApi.delete.mockResolvedValue({ data: { success: true } });
    renderPage();

    await screen.findAllByText("Galaxy S");
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
    await screen.findByRole("alertdialog", { name: "Delete this product?" });
    fireEvent.click(screen.getByRole("button", { name: "Delete product" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Delete this product?" })).toBeNull(),
    );
    expect(screen.getByText("Galaxy S was deleted")).toBeInTheDocument();
  });
});
