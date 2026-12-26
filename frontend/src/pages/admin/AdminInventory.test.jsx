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

import AdminInventory from "./AdminInventory";

const product = {
  _id: "p1",
  name: "Galaxy S",
  images: [],
  category: "c1",
  categoryName: "Phones",
  price: 900,
  mrp: 1000,
  stock: 10,
  status: "active",
  variantCount: 0,
  variants: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockResolvedValue({
    data: {
      products: [product],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    },
  });
});

describe("AdminInventory stock saves", () => {
  it("keeps the row category name when the stock response omits it", async () => {
    const withoutCategory = { ...product };
    delete withoutCategory.categoryName;
    adminApi.patch.mockResolvedValue({
      data: { product: { ...withoutCategory, stock: 12 } },
    });

    render(
      <MemoryRouter>
        <AdminInventory />
      </MemoryRouter>,
    );

    const inputs = await screen.findAllByLabelText("Stock for Galaxy S");
    expect(screen.getAllByText("Phones").length).toBeGreaterThan(0);

    fireEvent.change(inputs[0], { target: { value: "12" } });
    fireEvent.blur(inputs[0]);

    await waitFor(() =>
      expect(adminApi.patch).toHaveBeenCalledWith("/admin/products/p1/stock", { stock: 12 }),
    );
    expect(await screen.findByText("Galaxy S stock is now 12")).toBeInTheDocument();
    expect(screen.getAllByText("Phones").length).toBeGreaterThan(0);
    expect(screen.queryByText("No category")).toBeNull();
    expect(inputs[0]).toHaveValue(12);
  });
});
