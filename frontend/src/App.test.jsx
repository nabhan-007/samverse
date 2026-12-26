import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { lazy, Suspense } from "react";
import { Link, MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const shop = vi.hoisted(() => ({ mounts: 0, shouldThrow: false }));
vi.mock("./context/ShopContext", () => ({
  ShopProvider: ({ children }) => {
    shop.mounts += 1;
    if (shop.shouldThrow) throw new Error("storefront provider crash");
    return children;
  },
  useShop: () => ({ refreshCart: vi.fn(), cartCount: 0, wishlistCount: 0 }),
}));
vi.mock("./pages/admin/AdminSignIn", () => ({
  default: () => <h1>Admin sign in</h1>,
}));

import App, { RouteEffects } from "./App";
import AdminShell from "./components/admin/AdminShell";

function Shell() {
  const navigate = useNavigate();
  return (
    <>
      <RouteEffects />
      <Link to="/cart">Cart link</Link>
      <Link to="/profile/edit#personal">Personal link</Link>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
      <main id="main-content" tabIndex={-1}>
        content
      </main>
    </>
  );
}

const renderAt = (entries, initialIndex = 0) =>
  render(
    <MemoryRouter initialEntries={entries} initialIndex={initialIndex}>
      <Routes>
        <Route path="*" element={<Shell />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  document.title = "Samverse";
  document.body.focus();
});

describe("RouteEffects", () => {
  it("sets the title on first load without moving focus", () => {
    renderAt(["/"]);

    expect(document.title).toBe("Samverse");
    expect(screen.getByRole("main")).not.toHaveFocus();
  });

  it("moves focus to main and updates the title on push navigation", () => {
    renderAt(["/"]);

    fireEvent.click(screen.getByRole("link", { name: "Cart link" }));

    expect(document.title).toBe("Your cart | Samverse");
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("leaves focus alone for hash targets", () => {
    renderAt(["/"]);

    fireEvent.click(screen.getByRole("link", { name: "Personal link" }));

    expect(document.title).toBe("Edit profile | Samverse");
    expect(screen.getByRole("main")).not.toHaveFocus();
  });

  it("skips focus on back navigation", () => {
    renderAt(["/", "/cart"], 1);
    expect(document.title).toBe("Your cart | Samverse");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(document.title).toBe("Samverse");
    expect(screen.getByRole("main")).not.toHaveFocus();
  });

  it("moves focus to main after a lazy admin page replaces the drawer", async () => {
    localStorage.setItem("adminUser", JSON.stringify({ name: "Admin" }));
    const OrdersPage = () => (
      <AdminShell title="Orders">
        <p>Orders content</p>
      </AdminShell>
    );
    const ReturnsPage = () => (
      <AdminShell title="Returns">
        <p>Returns content</p>
      </AdminShell>
    );
    let loadReturns;
    const returnsReady = new Promise((resolve) => {
      loadReturns = resolve;
    });
    const LazyReturns = lazy(() => returnsReady.then(() => ({ default: ReturnsPage })));

    render(
      <MemoryRouter initialEntries={["/admin/orders"]}>
        <RouteEffects />
        <Suspense fallback={<p>Loading admin page</p>}>
          <Routes>
            <Route path="/admin/orders" element={<OrdersPage />} />
            <Route path="/admin/returns" element={<LazyReturns />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    const menu = screen.getByRole("button", { name: "Open admin navigation" });
    menu.focus();
    fireEvent.click(menu);
    const drawer = screen.getByRole("dialog", { name: "Admin navigation" });
    fireEvent.click(within(drawer).getByRole("link", { name: "Returns" }));

    await waitFor(() => expect(loadReturns).toBeTypeOf("function"));
    await act(async () => {
      loadReturns();
      await returnsReady;
    });

    expect(await screen.findByText("Returns content")).toBeInTheDocument();
    await waitFor(() => expect(document.getElementById("main-content")).toHaveFocus());
  });
});

describe("App providers", () => {
  it("does not mount the shopper context on admin routes", async () => {
    shop.mounts = 0;
    localStorage.removeItem("adminUser");
    window.history.pushState({}, "", "/admin/login");
    try {
      render(<App />);

      expect(await screen.findByRole("heading", { name: "Admin sign in" })).toBeInTheDocument();
      expect(shop.mounts).toBe(0);
    } finally {
      window.history.pushState({}, "", "/");
    }
  });

  it("catches a storefront crash in the root boundary", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    shop.shouldThrow = true;
    localStorage.removeItem("adminUser");
    window.history.pushState({}, "", "/");
    try {
      render(<App />);

      expect(
        await screen.findByRole("heading", { name: "Something broke on our side" }),
      ).toBeInTheDocument();
    } finally {
      shop.shouldThrow = false;
      window.history.pushState({}, "", "/");
      log.mockRestore();
    }
  });
});
