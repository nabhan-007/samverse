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
  default: ({ children, subtitle }) => (
    <div>
      <p>{subtitle}</p>
      {children}
    </div>
  ),
}));

import AdminReturns from "./AdminReturns";

const order = (ref, status = "requested") => ({
  orderRef: ref,
  user: { name: "Asha", email: "asha@example.com" },
  createdAt: "2026-01-01T00:00:00.000Z",
  items: [
    {
      name: "Phone",
      quantity: 1,
      lineTotal: 900,
      returnStatus: status,
      returnReason: "Screen flickers badly",
      returnRequestedAt: "2026-01-02T00:00:00.000Z",
    },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockImplementation((url, { params } = {}) => {
    if (params.return === "requested") {
      return Promise.resolve({ data: { orders: [], pagination: { total: 3 } } });
    }
    if (params.page === 2) {
      return Promise.resolve({
        data: {
          orders: [order("SV-PAGE2")],
          pagination: { page: 2, limit: 10, total: 12, totalPages: 2 },
        },
      });
    }
    return Promise.resolve({
      data: {
        orders: [order("SV-PAGE1")],
        pagination: { page: 1, limit: 10, total: 12, totalPages: 2 },
      },
    });
  });
});

describe("AdminReturns pagination", () => {
  it("loads page 1 with server pagination and counts waiting from the requested total", async () => {
    render(
      <MemoryRouter>
        <AdminReturns />
      </MemoryRouter>,
    );

    expect(await screen.findByText("SV-PAGE1")).toBeInTheDocument();
    expect(screen.getByText("3 waiting for a decision")).toBeInTheDocument();
    expect(adminApi.get).toHaveBeenCalledWith("/admin/orders", {
      params: { return: "all", page: 1, limit: 10 },
    });
    expect(adminApi.get).toHaveBeenCalledWith("/admin/orders", {
      params: { return: "requested", page: 1, limit: 1 },
    });
  });

  it("requests page 2 and shows the next page of returns", async () => {
    render(
      <MemoryRouter>
        <AdminReturns />
      </MemoryRouter>,
    );

    await screen.findByText("SV-PAGE1");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("SV-PAGE2")).toBeInTheDocument();
    expect(adminApi.get).toHaveBeenCalledWith("/admin/orders", {
      params: { return: "all", page: 2, limit: 10 },
    });
    expect(screen.getByText(/12 orders with returns/)).toBeInTheDocument();
    expect(screen.getByText(/Page 2 of 2/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("SV-PAGE1")).toBeNull());
  });
});
