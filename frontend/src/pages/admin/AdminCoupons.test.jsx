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

  it("shows a visible error and leaves the coupon unchanged when toggling fails", async () => {
    const coupon = {
      _id: "c1",
      code: "SAVE10",
      description: "Ten off",
      type: "flat",
      value: 10,
      scope: "all",
      minCartValue: 0,
      stackGroup: "catalog",
      usedCount: 0,
      isActive: true,
    };
    adminApi.get.mockImplementation((url) => {
      if (url === "/admin/coupons") {
        return Promise.resolve({
          data: { data: { coupons: [coupon], pagination: { totalPages: 1, total: 1 } } },
        });
      }
      return Promise.resolve({ data: { categories: [] } });
    });
    adminApi.patch.mockRejectedValue({ response: { data: { message: "Toggle broke" } } });

    render(<AdminCoupons />);
    expect(await screen.findByText("SAVE10")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Disable" }));

    expect(await screen.findByText("Toggle broke")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(adminApi.patch).toHaveBeenCalledWith("/admin/coupons/c1/toggle");
    expect(
      adminApi.get.mock.calls.filter(([url]) => url === "/admin/coupons"),
    ).toHaveLength(1);
  });

  it("searches categories and keeps selected category chips across searches", async () => {
    adminApi.get.mockImplementation((url, config = {}) => {
      if (url === "/admin/categories") {
        const search = config.params?.search || "";
        if (search === "hair") {
          return Promise.resolve({ data: { categories: [{ _id: "c2", name: "Hair" }] } });
        }
        return Promise.resolve({ data: { categories: [{ _id: "c1", name: "Phones" }] } });
      }
      return Promise.resolve({
        data: { data: { coupons: [], pagination: { totalPages: 1, total: 0 } } },
      });
    });

    render(<AdminCoupons />);
    await screen.findByText("No coupons yet");
    fireEvent.click(screen.getByRole("button", { name: "Add coupon" }));
    fireEvent.change(screen.getByLabelText("Scope"), { target: { value: "category" } });

    fireEvent.click(await screen.findByRole("checkbox", { name: "Phones" }));
    expect(screen.getByRole("button", { name: "Remove Phones" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search categories for coupon scope"), {
      target: { value: "hair" },
    });
    await waitFor(
      () =>
        expect(adminApi.get).toHaveBeenCalledWith("/admin/categories", {
          params: { search: "hair", page: 1, limit: 20, status: "all" },
        }),
      { timeout: 1500 },
    );

    fireEvent.click(await screen.findByRole("checkbox", { name: "Hair" }));
    expect(screen.getByRole("button", { name: "Remove Phones" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Hair" })).toBeInTheDocument();
    expect(screen.getByText("2 selected")).toBeInTheDocument();
  });

  it("clears null caps in the edit form and saves blank caps as null", async () => {
    const coupon = {
      _id: "c2",
      code: "NULLCAP",
      description: "Unlimited coupon",
      type: "flat",
      value: 100,
      maxDiscount: null,
      minCartValue: 0,
      expiresAt: null,
      maxUses: null,
      maxUsesPerUser: null,
      usedCount: 0,
      scope: "all",
      categoryIds: [],
      productIds: [],
      eligibleCities: [],
      eligibleStates: [],
      stackGroup: "catalog",
      isActive: true,
    };
    adminApi.get.mockImplementation((url) => {
      if (url === "/admin/coupons") {
        return Promise.resolve({
          data: { data: { coupons: [coupon], pagination: { totalPages: 1, total: 1 } } },
        });
      }
      return Promise.resolve({ data: { categories: [] } });
    });
    adminApi.patch.mockResolvedValue({ data: { data: {} } });

    render(<AdminCoupons />);
    expect(await screen.findByText("NULLCAP")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog", { name: "Edit coupon" })).toBeInTheDocument();

    expect(screen.getByLabelText("Max discount (₹)").value).toBe("");
    expect(screen.getByLabelText("Max uses").value).toBe("");
    expect(screen.getByLabelText("Max uses per user").value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Save coupon" }));
    await waitFor(() =>
      expect(adminApi.patch).toHaveBeenCalledWith(
        "/admin/coupons/c2",
        expect.objectContaining({
          maxDiscount: null,
          maxUses: null,
          maxUsesPerUser: null,
        }),
      ),
    );
  });
});

describe("AdminCoupons delete", () => {
  const coupon = (overrides = {}) => ({
    _id: "c1",
    code: "SAVE10",
    description: "Ten off",
    type: "flat",
    value: 10,
    scope: "all",
    minCartValue: 0,
    stackGroup: "catalog",
    usedCount: 0,
    isActive: true,
    ...overrides,
  });

  const mockList = (list) =>
    adminApi.get.mockImplementation((url) => {
      if (url === "/admin/coupons") {
        return Promise.resolve({
          data: { data: { coupons: list, pagination: { totalPages: 1, total: list.length } } },
        });
      }
      return Promise.resolve({ data: { categories: [] } });
    });

  it("confirms and deletes an unused coupon", async () => {
    mockList([coupon()]);
    adminApi.delete.mockResolvedValue({ data: { success: true, data: {} } });
    render(<AdminCoupons />);
    expect(await screen.findByText("SAVE10")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete SAVE10" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete coupon" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(adminApi.delete).toHaveBeenCalledWith("/admin/coupons/c1"));
    expect(await screen.findByText("SAVE10 deleted")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("keeps the dialog open with the server message when delete is refused", async () => {
    mockList([coupon()]);
    adminApi.delete.mockRejectedValue({
      response: { data: { message: "This coupon has been used. Disable it instead of deleting." } },
    });
    render(<AdminCoupons />);
    await screen.findByText("SAVE10");

    fireEvent.click(screen.getByRole("button", { name: "Delete SAVE10" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete coupon" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This coupon has been used. Disable it instead of deleting.",
    );
    expect(adminApi.delete).toHaveBeenCalledTimes(1);
  });

  it("disables delete for a coupon that has been used", async () => {
    mockList([coupon({ usedCount: 2 })]);
    render(<AdminCoupons />);
    expect(await screen.findByText("SAVE10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete SAVE10" })).toBeDisabled();
  });
});

describe("AdminCoupons client validation", () => {
  const openForm = async () => {
    render(<AdminCoupons />);
    await screen.findByText("No coupons yet");
    fireEvent.click(screen.getByRole("button", { name: "Add coupon" }));
  };

  it("blocks saving with an invalid code and a missing value", async () => {
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: "Save coupon" }));

    expect(await screen.findByText("Use 3-20 letters, numbers or hyphens")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid value")).toBeInTheDocument();
    expect(adminApi.post).not.toHaveBeenCalled();
  });

  it("rejects a percentage above 100 and a fractional max uses", async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "save50" } });
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "percent" } });
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "150" } });
    fireEvent.change(screen.getByLabelText("Max uses"), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save coupon" }));

    expect(
      await screen.findByText("A percentage coupon cannot exceed 100%"),
    ).toBeInTheDocument();
    expect(screen.getByText("Enter a whole number, 1 or more")).toBeInTheDocument();
    expect(adminApi.post).not.toHaveBeenCalled();
  });

  it("saves a valid new coupon", async () => {
    adminApi.post.mockResolvedValue({ data: { data: {} } });
    await openForm();
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "save10" } });
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save coupon" }));

    await waitFor(() =>
      expect(adminApi.post).toHaveBeenCalledWith(
        "/admin/coupons",
        expect.objectContaining({
          code: "save10",
          type: "flat",
          value: "100",
          scope: "all",
        }),
      ),
    );
  });
});
