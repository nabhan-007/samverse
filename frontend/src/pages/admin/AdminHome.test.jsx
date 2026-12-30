import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminApi = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));
const http = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../api/admin", () => ({ default: adminApi, clearAdmin: vi.fn() }));
vi.mock("../../api/axios", () => ({ default: http, assetUrl: (path) => path || "" }));
vi.mock("../../components/admin/AdminShell", () => ({
  default: ({ children, title }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

import AdminHome from "./AdminHome";
import { getHome, resetHomeCache } from "../../api/home";

const product = (id, name) => ({
  _id: id,
  name,
  images: [],
  category: { name: "Phones" },
});

const homeData = () => ({
  sections: {
    hero: [],
    deal: [],
    featured: [product("p1", "Galaxy One")],
    bestseller: [],
  },
  limits: { featured: 4, bestseller: 4 },
  products: [product("p2", "Galaxy Two")],
});

const renderHome = () =>
  render(
    <MemoryRouter>
      <AdminHome />
    </MemoryRouter>,
  );

beforeEach(() => {
  resetHomeCache();
  vi.clearAllMocks();
});

describe("AdminHome", () => {
  it("blocks the editor and save after a failed load, then recovers on retry", async () => {
    adminApi.get.mockRejectedValueOnce({
      response: { status: 503, data: { message: "Home service down" } },
    });
    renderHome();

    expect(await screen.findByText("Home service down")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save home page" })).toBeNull();
    expect(screen.queryByText("Everything saved")).toBeNull();
    expect(screen.queryByLabelText("featured slots shown")).toBeNull();
    expect(adminApi.put).not.toHaveBeenCalled();

    adminApi.get.mockResolvedValueOnce({ data: homeData() });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Galaxy One")).toBeInTheDocument();
    expect(screen.queryByText("Home service down")).toBeNull();
    expect(screen.getByRole("button", { name: "Save home page" })).toBeDisabled();
  });

  it("lets a limit be cleared and saves the new number", async () => {
    adminApi.get.mockResolvedValue({ data: homeData() });
    adminApi.put.mockResolvedValue({ data: homeData() });
    renderHome();

    await screen.findByText("Galaxy One");
    const input = screen.getByLabelText("featured slots shown");
    fireEvent.change(input, { target: { value: "" } });
    expect(input).toHaveValue(null);
    expect(screen.getByText("Everything saved")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "6" } });
    expect(input).toHaveValue(6);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save home page" }));

    await waitFor(() => expect(adminApi.put).toHaveBeenCalledTimes(1));
    expect(adminApi.put).toHaveBeenCalledWith("/admin/home", {
      sections: {
        hero: [],
        deal: [],
        featured: ["p1"],
        bestseller: [],
      },
      limits: { featured: 6, bestseller: 4 },
    });
  });

  it("clamps an out-of-range limit before saving", async () => {
    adminApi.get.mockResolvedValue({ data: homeData() });
    adminApi.put.mockResolvedValue({
      data: { ...homeData(), limits: { featured: 12, bestseller: 4 } },
    });
    renderHome();

    await screen.findByText("Galaxy One");
    fireEvent.change(screen.getByLabelText("featured slots shown"), {
      target: { value: "99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save home page" }));

    await waitFor(() => expect(adminApi.put).toHaveBeenCalledTimes(1));
    expect(adminApi.put).toHaveBeenCalledWith(
      "/admin/home",
      expect.objectContaining({ limits: { featured: 12, bestseller: 4 } }),
    );
  });

  it("clears the cached storefront home after a successful save", async () => {
    http.get.mockResolvedValue({ data: { sections: {} } });
    adminApi.get.mockResolvedValue({ data: homeData() });
    adminApi.put.mockResolvedValue({ data: homeData() });
    renderHome();

    await screen.findByText("Galaxy One");
    await getHome();
    expect(http.get).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("featured slots shown"), {
      target: { value: "6" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save home page" }));

    expect(await screen.findByText("Home page saved")).toBeInTheDocument();
    await getHome();
    expect(http.get).toHaveBeenCalledTimes(2);
  });
});
