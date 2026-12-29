import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminApi = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));

vi.mock("../../api/admin", () => ({ default: adminApi, clearAdmin: vi.fn() }));
vi.mock("../../api/axios", () => ({ assetUrl: (path) => path }));
vi.mock("../../components/admin/AdminShell", () => ({
  default: ({ children }) => <div>{children}</div>,
}));

import AdminOrderDetail from "./AdminOrderDetail";

const baseOrder = (overrides = {}) => ({
  orderRef: "SV-TEST-1",
  status: "delivered",
  createdAt: "2026-01-01T00:00:00.000Z",
  statusHistory: [
    { status: "placed", at: "2026-01-01T00:00:00.000Z" },
    { status: "delivered", at: "2026-01-02T00:00:00.000Z" },
  ],
  items: [
    {
      productId: "p1",
      name: "Galaxy S",
      image: null,
      variantLabel: null,
      quantity: 1,
      price: 900,
      lineTotal: 900,
      status: "active",
      returnStatus: "none",
      returnReason: "",
    },
  ],
  user: { name: "Asha", email: "asha@example.com", phone: null },
  address: {
    name: "Asha",
    address: "1 Main St",
    city: "Calicut",
    state: "Kerala",
    pin: "673001",
    phone: "9876543210",
  },
  subtotal: 900,
  activeSubtotal: 900,
  discounts: [],
  total: 900,
  amountDue: 900,
  ...overrides,
});

const renderOrder = () =>
  render(
    <MemoryRouter initialEntries={["/admin/orders/SV-TEST-1"]}>
      <Routes>
        <Route path="/admin/orders/:orderRef" element={<AdminOrderDetail />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AdminOrderDetail return guard", () => {
  it("keeps the step-back button on a normal delivered order", async () => {
    adminApi.get.mockResolvedValue({ data: { data: baseOrder() } });
    renderOrder();

    expect(
      await screen.findByRole("button", { name: "Step back to Shipped" }),
    ).toBeInTheDocument();
  });

  it("hides step back and cancel when an item has a requested return", async () => {
    const order = baseOrder({
      status: "packed",
      statusHistory: [
        { status: "placed", at: "2026-01-01T00:00:00.000Z" },
        { status: "packed", at: "2026-01-02T00:00:00.000Z" },
      ],
      items: [
        {
          ...baseOrder().items[0],
          status: "return_requested",
          returnStatus: "requested",
          returnReason: "Damaged screen",
        },
      ],
    });
    adminApi.get.mockResolvedValue({ data: { data: order } });
    renderOrder();

    expect(await screen.findByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Step back/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  });

  it("hides step back when a line has an approved return status", async () => {
    const order = baseOrder({
      items: [
        {
          ...baseOrder().items[0],
          status: "active",
          returnStatus: "approved",
        },
      ],
    });
    adminApi.get.mockResolvedValue({ data: { data: order } });
    renderOrder();

    expect(await screen.findByText("Galaxy S")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Step back/ })).toBeNull();
  });

  it("shows Razorpay payment details for a paid online order", async () => {
    const order = baseOrder({
      status: "placed",
      paymentMethod: "razorpay",
      paymentStatus: "paid",
      razorpayPaymentId: "pay_test_admin",
      statusHistory: [{ status: "placed", at: "2026-01-01T00:00:00.000Z" }],
    });
    adminApi.get.mockResolvedValue({ data: { data: order } });
    renderOrder();

    expect(await screen.findByText("Paid online")).toBeInTheDocument();
    expect(screen.getByText(/₹900 was paid via Razorpay/)).toBeInTheDocument();
    expect(screen.getByText("pay_test_admin")).toBeInTheDocument();
  });
});
