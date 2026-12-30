import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/admin", async (importOriginal) => ({
  ...(await importOriginal()),
  default: { post: vi.fn() },
}));

import AdminSignIn from "./AdminSignIn";

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe("AdminSignIn session guard", () => {
  it("shows the sign-in form when the stored admin marker is corrupt", () => {
    localStorage.setItem("adminUser", "{not-json");
    render(
      <MemoryRouter initialEntries={["/admin/login"]}>
        <Routes>
          <Route path="/admin/login" element={<AdminSignIn />} />
          <Route path="/admin/users" element={<p>Admin users</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByText("Admin users")).toBeNull();
  });

  it("validates email and password before calling the admin login API", async () => {
    const adminApi = (await import("../../api/admin")).default;
    render(
      <MemoryRouter initialEntries={["/admin/login"]}>
        <Routes>
          <Route path="/admin/login" element={<AdminSignIn />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Enter your password")).toBeInTheDocument();
    expect(adminApi.post).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "admin@samverse.in" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "AdminPass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(adminApi.post).toHaveBeenCalledWith("/admin/auth/login", {
      email: "admin@samverse.in",
      password: "AdminPass1",
    });
  });
});