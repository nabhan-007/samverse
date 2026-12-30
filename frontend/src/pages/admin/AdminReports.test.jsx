import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import AdminReports from "./AdminReports";

const report = (overrides = {}) => ({
  range: {
    preset: "daily",
    from: "2026-12-30",
    to: "2026-12-30",
    label: "2026-12-30",
    ...(overrides.range || {}),
  },
  summary: {
    salesCount: 2,
    baseValue: 4000,
    itemDiscount: 500,
    orderAmount: 3500,
    couponDiscount: 250,
    totalDiscount: 750,
    netSales: 3250,
    totalRefunded: 200,
    netRealized: 3050,
    ...(overrides.summary || {}),
  },
  coupons: [{ code: "SAVE10", uses: 2, discount: 250 }],
  rows: [
    {
      orderRef: "SV-1",
      date: "30 Dec 2026, 10:00 am",
      customer: "Asha Rao",
      status: "delivered",
      paymentMethod: "razorpay",
      paymentStatus: "paid",
      orderAmount: 3500,
      itemDiscount: 500,
      baseValue: 4000,
      couponDiscount: 250,
      netSales: 3250,
      refundedAmount: 200,
      netRealized: 3050,
    },
  ],
  pagination: { page: 1, limit: 50, total: 1, totalPages: 1, ...(overrides.pagination || {}) },
  ...Object.fromEntries(
    Object.entries(overrides).filter(([key]) => !["range", "summary", "pagination"].includes(key)),
  ),
});

let clickedDownloads = [];

beforeEach(() => {
  vi.clearAllMocks();
  clickedDownloads = [];
  URL.createObjectURL = vi.fn(() => "blob:report");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() {
    clickedDownloads.push(this.download);
  });
  adminApi.get.mockResolvedValue({ data: { data: report() } });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AdminReports", () => {
  it("loads the daily report and renders summary, coupons and orders", async () => {
    render(<AdminReports />);

    expect(await screen.findByText("SAVE10")).toBeInTheDocument();
    expect(adminApi.get).toHaveBeenCalledWith("/admin/reports/sales", {
      params: { preset: "daily", page: 1, limit: 50 },
    });
    const stat = (label) =>
      screen.getByText(label, { selector: "dt" }).nextElementSibling.textContent;
    expect(stat("Sales count")).toBe("2");
    expect(stat("Base value")).toBe("₹4,000");
    expect(stat("Offer discount")).toBe("₹500");
    expect(stat("Coupon discount")).toBe("₹250");
    expect(stat("Total discount")).toBe("₹750");
    expect(stat("Net sales")).toBe("₹3,250");
    expect(stat("Refunded")).toBe("₹200");
    expect(stat("Net realized")).toBe("₹3,050");
    expect(screen.getByText("SV-1")).toBeInTheDocument();
    expect(screen.getByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByText("razorpay / paid")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
  });

  it("sends custom dates and skips the request when a date is cleared", async () => {
    render(<AdminReports />);
    await screen.findByText("SAVE10");

    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    await waitFor(() =>
      expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reports/sales", {
        params: expect.objectContaining({ preset: "custom", page: 1, limit: 50 }),
      }),
    );

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-15" } });
    await waitFor(() =>
      expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reports/sales", {
        params: { preset: "custom", from: "2026-12-01", to: "2026-12-15", page: 1, limit: 50 },
      }),
    );

    const callsBefore = adminApi.get.mock.calls.length;
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "" } });
    expect(
      await screen.findByText("Choose both a from date and a to date"),
    ).toBeInTheDocument();
    expect(adminApi.get.mock.calls.length).toBe(callsBefore);
  });

  it("shows the server error message when the report request fails", async () => {
    adminApi.get.mockRejectedValueOnce({
      response: { data: { message: "The from date must be on or before the to date" } },
    });
    render(<AdminReports />);
    expect(
      await screen.findByText("The from date must be on or before the to date"),
    ).toHaveAttribute("role", "alert");
    expect(screen.queryByText("Download PDF")).toBeNull();
  });

  it("pages to the next report page", async () => {
    adminApi.get
      .mockResolvedValueOnce({
        data: { data: report({ pagination: { page: 1, total: 2, totalPages: 2 } }) },
      })
      .mockResolvedValueOnce({
        data: {
          data: report({
            rows: [{ ...report().rows[0], orderRef: "SV-2", customer: "Bala" }],
            pagination: { page: 2, total: 2, totalPages: 2 },
          }),
        },
      });
    render(<AdminReports />);
    await screen.findByText("SV-1");

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("SV-2")).toBeInTheDocument();
    expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reports/sales", {
      params: { preset: "daily", page: 2, limit: 50 },
    });
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("downloads sales PDF and XLSX blobs with the server filename", async () => {
    adminApi.get.mockImplementation((url) => {
      if (url === "/admin/reports/sales/export") {
        return Promise.resolve({
          data: new Blob(["file-body"]),
          headers: { "content-disposition": 'attachment; filename="samverse-sales-2026-12-30.pdf"' },
        });
      }
      return Promise.resolve({ data: { data: report() } });
    });
    render(<AdminReports />);
    await screen.findByText("SAVE10");

    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(clickedDownloads).toHaveLength(1));
    expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reports/sales/export", {
      params: { preset: "daily", format: "pdf" },
      responseType: "blob",
    });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickedDownloads[0]).toBe("samverse-sales-2026-12-30.pdf");

    adminApi.get.mockImplementation((url) => {
      if (url === "/admin/reports/ledger/export") {
        return Promise.resolve({
          data: new Blob(["ledger-body"]),
          headers: {},
        });
      }
      return Promise.resolve({ data: { data: report() } });
    });
    fireEvent.click(screen.getByRole("button", { name: "Ledger Excel" }));
    await waitFor(() => expect(clickedDownloads).toHaveLength(2));
    expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reports/ledger/export", {
      params: { preset: "daily", format: "xlsx" },
      responseType: "blob",
    });
    expect(clickedDownloads[1]).toBe("samverse-ledger-2026-12-30.xlsx");
  });

  it("reads the JSON error message out of a failed blob download", async () => {
    adminApi.get.mockImplementation((url) => {
      if (url === "/admin/reports/sales/export") {
        return Promise.reject({
          response: {
            data: new Blob([
              JSON.stringify({ message: "This range has more than 5000 orders. Narrow the date range." }),
            ]),
          },
        });
      }
      return Promise.resolve({ data: { data: report() } });
    });
    render(<AdminReports />);
    await screen.findByText("SAVE10");

    fireEvent.click(screen.getByRole("button", { name: "Download Excel" }));
    expect(
      await screen.findByText("This range has more than 5000 orders. Narrow the date range."),
    ).toHaveAttribute("role", "alert");
    expect(clickedDownloads).toHaveLength(0);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
