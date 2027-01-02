import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

import AdminDashboard from "./AdminDashboard";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const currentYear = new Date().getFullYear();

const monthlyBuckets = MONTHS.map((label, index) => ({
  key: index + 1,
  label,
  orders: index === 1 ? 1 : 0,
  sales: index === 1 ? 500 : 0,
}));

const dashboard = (overrides = {}) => ({
  period: "monthly",
  year: currentYear,
  years: [currentYear, currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4],
  chart: { period: "monthly", year: currentYear, buckets: monthlyBuckets },
  tops: {
    products: [{ id: "p1", name: "Pixel 10", qty: 4, revenue: 80000 }],
    categories: [{ id: "c1", name: "Phones", qty: 4, revenue: 80000 }],
    brands: [{ id: "google", name: "Google", qty: 4, revenue: 80000 }],
  },
  ...overrides,
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminDashboard />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockResolvedValue({ data: { data: dashboard() } });
});

describe("AdminDashboard", () => {
  it("renders the monthly chart, values table and all-time tops", async () => {
    renderPage();

    const chart = await screen.findByRole("img", {
      name: new RegExp(`Monthly sales for ${currentYear}: total ₹500 across 1 order$`),
    });
    expect(chart).toBeInTheDocument();
    expect(adminApi.get).toHaveBeenCalledWith("/admin/reports/dashboard", {
      params: { period: "monthly", year: String(currentYear) },
    });

    const values = screen.getByRole("table", { name: "Chart values" });
    expect(within(values).getByText("Feb")).toBeInTheDocument();
    expect(within(values).getAllByText("₹500").length).toBeGreaterThan(0);

    for (const heading of [
      "Top 10 products (All-time)",
      "Top 10 categories (All-time)",
      "Top 10 brands (All-time)",
    ]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(screen.getAllByText("Pixel 10").length).toBe(1);
    expect(screen.getAllByText("Google").length).toBe(1);
    expect(screen.getAllByText("₹80,000").length).toBe(3);
    expect(screen.getByRole("link", { name: "Ledger book" })).toHaveAttribute(
      "href",
      "/admin/reports",
    );
  });

  it("switches to yearly buckets and requests the chosen year", async () => {
    adminApi.get.mockImplementation((url, { params }) => {
      if (params.period === "yearly") {
        return Promise.resolve({
          data: {
            data: dashboard({
              period: "yearly",
              year: Number(params.year),
              chart: {
                period: "yearly",
                year: Number(params.year),
                buckets: [currentYear - 4, currentYear - 3, currentYear - 2, currentYear - 1, currentYear].map((label) => ({
                  key: label,
                  label: String(label),
                  orders: label === Number(params.year) ? 2 : 0,
                  sales: label === Number(params.year) ? 900 : 0,
                })),
              },
            }),
          },
        });
      }
      return Promise.resolve({ data: { data: dashboard() } });
    });
    renderPage();
    await screen.findByRole("img");

    fireEvent.click(screen.getByRole("button", { name: "Yearly" }));
    await waitFor(() =>
      expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reports/dashboard", {
        params: { period: "yearly", year: String(currentYear) },
      }),
    );
    expect(
      await screen.findByRole("img", {
        name: new RegExp(`Yearly sales for ${currentYear - 4} to ${currentYear}: total ₹900`),
      }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Year"), {
      target: { value: String(currentYear - 1) },
    });
    await waitFor(() =>
      expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reports/dashboard", {
        params: { period: "yearly", year: String(currentYear - 1) },
      }),
    );
    expect(
      await screen.findByRole("img", { name: new RegExp(`total ₹900 across 2 orders`) }),
    ).toBeInTheDocument();
  });

  it("shows an error with retry when the dashboard request fails", async () => {
    adminApi.get
      .mockRejectedValueOnce({ response: { data: { message: "Choose a valid year" } } })
      .mockResolvedValueOnce({ data: { data: dashboard() } });
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a valid year");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("img")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
