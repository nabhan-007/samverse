import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminApi = vi.hoisted(() => ({ post: vi.fn(() => Promise.resolve({})) }));
const clearAdmin = vi.hoisted(() => vi.fn());

vi.mock("../../api/admin", async (importOriginal) => ({
  ...(await importOriginal()),
  default: adminApi,
  clearAdmin,
}));

import AdminShell from "./AdminShell";

const renderShell = () =>
  render(
    <MemoryRouter initialEntries={["/admin/orders"]}>
      <AdminShell title="Orders" subtitle="All orders">
        <p>Admin content</p>
      </AdminShell>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem("adminUser", JSON.stringify({ name: "Admin" }));
});

describe("AdminShell mobile navigation", () => {
  it("opens a drawer with every section and closes on Escape returning focus", () => {
    renderShell();

    const menu = screen.getByRole("button", { name: "Open admin navigation" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    menu.focus();
    fireEvent.click(menu);

    expect(menu).toHaveAttribute("aria-expanded", "true");
    const drawer = screen.getByRole("dialog", { name: "Admin navigation" });
    expect(drawer).toHaveFocus();

    for (const label of [
      "Dashboard",
      "Home page",
      "Orders",
      "Returns",
      "Reports",
      "Users",
      "Categories",
      "Products",
      "Inventory",
      "Reviews",
      "Coupons",
      "Back to store",
    ]) {
      expect(within(drawer).getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(within(drawer).getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    const current = within(drawer).getByRole("link", { name: "Orders" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.className).toContain("bg-white/[0.08]");

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Admin navigation" })).toBeNull();
    expect(menu).toHaveFocus();
  });

  it("lets routing own focus when a drawer link changes page", async () => {
    renderShell();

    const menu = screen.getByRole("button", { name: "Open admin navigation" });
    menu.focus();
    fireEvent.click(menu);
    const drawer = screen.getByRole("dialog", { name: "Admin navigation" });
    fireEvent.click(within(drawer).getByRole("link", { name: "Returns" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Admin navigation" })).toBeNull(),
    );
    expect(menu).not.toHaveFocus();
  });
});

describe("AdminShell skip link", () => {
  it("is the first focusable control and targets main content", () => {
    const { container } = renderShell();
    const skip = screen.getByRole("link", { name: "Skip to content" });

    expect(skip).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(container.querySelector("a[href], button, input, select, textarea")).toBe(skip);
  });
});

describe("AdminShell session guard", () => {
  it("sends a corrupt stored admin marker to the login page instead of crashing", () => {
    localStorage.setItem("adminUser", "{not-json");
    render(
      <MemoryRouter initialEntries={["/admin/orders"]}>
        <Routes>
          <Route
            path="/admin/orders"
            element={
              <AdminShell title="Orders">
                <p>Admin content</p>
              </AdminShell>
            }
          />
          <Route path="/admin/login" element={<p>Admin login</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Admin login")).toBeInTheDocument();
  });
});
