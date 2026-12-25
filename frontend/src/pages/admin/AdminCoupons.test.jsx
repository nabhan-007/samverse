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

import AdminCoupons from "./AdminCoupons";

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockImplementation((url) => {
    if (url === "/admin/categories") return Promise.resolve({ data: { categories: [] } });
    return Promise.resolve({
      data: { data: { coupons: [], pagination: { totalPages: 1, total: 0 } } },
    });
  });
});

describe("AdminCoupons form dialog", () => {
  it("takes focus, closes on Escape and returns focus to the trigger", async () => {
    render(<AdminCoupons />);

    expect(await screen.findByText("No coupons yet")).toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Add coupon" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "New coupon" });
    expect(dialog).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "New coupon" })).toBeNull();
    expect(trigger).toHaveFocus();
  });
});
