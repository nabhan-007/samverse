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

import AdminOffers from "./AdminOffers";

const offers = [
  {
    _id: "o1",
    scope: "referral",
    title: "Invite a friend",
    description: "Gift",
    type: "flat",
    value: 250,
    code: "REF-ABC",
    token: "a".repeat(32),
    maxUses: 10,
    usedCount: 2,
    isActive: true,
    status: "live",
    startsAt: null,
    endsAt: null,
    product: null,
    category: null,
  },
  {
    _id: "o2",
    scope: "product",
    title: "Phone deal",
    type: "percent",
    value: 10,
    usedCount: 0,
    isActive: true,
    status: "live",
    startsAt: null,
    endsAt: null,
    product: { _id: "p1", name: "Galaxy S25" },
    category: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.post.mockResolvedValue({ data: { data: {} } });
  adminApi.delete.mockResolvedValue({ data: { data: {} } });
  adminApi.get.mockImplementation((url) => {
    if (url === "/admin/offers") return Promise.resolve({ data: { data: offers } });
    if (url === "/admin/categories") {
      return Promise.resolve({ data: { categories: [{ _id: "c1", name: "Phones" }] } });
    }
    if (url === "/admin/products") {
      return Promise.resolve({
        data: { products: [{ _id: "p1", name: "Galaxy S25", price: 1000 }] },
      });
    }
    return Promise.resolve({ data: {} });
  });
});

describe("AdminOffers", () => {
  it("lists offers, focuses the form dialog and closes it on Escape", async () => {
    render(<AdminOffers />);

    expect(await screen.findByText("Invite a friend")).toBeInTheDocument();
    expect(screen.getByText("2 / 10")).toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Add offer" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "New offer" });
    expect(dialog).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "New offer" })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("creates a category offer with the selected category", async () => {
    render(<AdminOffers />);
    await screen.findByText("Phone deal");
    fireEvent.click(screen.getByRole("button", { name: "Add offer" }));

    fireEvent.change(screen.getByLabelText("Scope"), { target: { value: "category" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Monsoon sale" } });
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "15" } });
    fireEvent.change(await screen.findByLabelText("Category"), { target: { value: "c1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save offer" }));

    await waitFor(() =>
      expect(adminApi.post).toHaveBeenCalledWith(
        "/admin/offers",
        expect.objectContaining({
          scope: "category",
          category: "c1",
          title: "Monsoon sale",
          value: 15,
          type: "percent",
        }),
      ),
    );
    expect(await screen.findByText("Offer created")).toBeInTheDocument();
  });

  it("rejects an oversized referral reward before posting", async () => {
    render(<AdminOffers />);
    await screen.findByText("Phone deal");
    fireEvent.click(screen.getByRole("button", { name: "Add offer" }));

    fireEvent.change(screen.getByLabelText("Scope"), { target: { value: "referral" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Too much" } });
    fireEvent.change(screen.getByLabelText("Wallet reward (₹)"), { target: { value: "5001" } });
    fireEvent.click(screen.getByRole("button", { name: "Save offer" }));

    expect(await screen.findByText("A referral reward cannot exceed ₹5000")).toBeInTheDocument();
    expect(adminApi.post).not.toHaveBeenCalled();
  });

  it("confirms delete in the dialog and blocks deleting used offers", async () => {
    render(<AdminOffers />);
    await screen.findByText("Phone deal");

    const deleteButtons = screen.getAllByRole("button", { name: "Delete" });
    expect(deleteButtons[0]).toBeDisabled();

    fireEvent.click(deleteButtons[1]);
    const dialog = await screen.findByRole("alertdialog", { name: "Delete offer" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(adminApi.delete).toHaveBeenCalledWith("/admin/offers/o2"));
    expect(await screen.findByText("Phone deal deleted")).toBeInTheDocument();
  });
});
