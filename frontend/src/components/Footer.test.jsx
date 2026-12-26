import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import { resetHomeCache } from "../api/home";
import Footer from "./Footer";

beforeEach(() => {
  resetHomeCache();
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: { categories: [] } });
});

describe("Footer", () => {
  it("links Shipping & Returns to the support shipping section", () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Shipping & Returns" })).toHaveAttribute(
      "href",
      "/support#shipping",
    );
    expect(screen.queryByRole("link", { name: "Terms of Sale" })).toBeNull();
  });
});
