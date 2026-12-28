import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import Coupons from "./Coupons";

const renderPage = () =>
  render(
    <MemoryRouter>
      <Coupons />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Coupons", () => {
  it("shows an error with Retry instead of the empty copy when loading fails", async () => {
    api.get.mockRejectedValueOnce({
      response: { status: 500, data: { message: "Coupons down" } },
    });
    renderPage();

    expect(await screen.findByText("Coupons down")).toBeInTheDocument();
    expect(screen.queryByText("No live coupons right now")).toBeNull();

    api.get.mockResolvedValueOnce({
      data: {
        data: {
          coupons: [
            { code: "SAVE10", type: "percent", value: 10, description: "Ten percent off" },
          ],
        },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("SAVE10")).toBeInTheDocument();
    expect(screen.getByText("10% off")).toBeInTheDocument();
    expect(screen.queryByText("Coupons down")).toBeNull();
  });

  it("keeps the empty copy for a successful empty coupon list", async () => {
    api.get.mockResolvedValueOnce({ data: { data: { coupons: [] } } });
    renderPage();

    expect(await screen.findByText("No live coupons right now")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not claim a coupon was copied when the clipboard rejects", async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error("blocked")).mockResolvedValueOnce();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    api.get.mockResolvedValueOnce({
      data: {
        data: {
          coupons: [{ code: "SAVE10", type: "percent", value: 10, description: "Ten percent off" }],
        },
      },
    });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Copy code" }));
    expect(
      await screen.findByText("Couldn't copy. Select the code and copy it yourself."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't copy/)).toBeNull();
  });
});
