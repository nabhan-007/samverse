import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../api/axios", () => ({ default: api, assetUrl: (path) => path }));

import Reviews from "./Reviews";

const review = {
  _id: "r1",
  userName: "Asha",
  title: "Great phone",
  body: "Battery lasts all day.",
  rating: 5,
  createdAt: "2026-12-01T10:00:00.000Z",
  images: [],
};

const renderReviews = (user = null) =>
  render(
    <MemoryRouter>
      <Reviews productId="p1" rating={{ average: 4.5, count: 12 }} user={user} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Reviews", () => {
  it("shows a load error with Retry instead of no-reviews copy or a zero count", async () => {
    api.get.mockRejectedValue({
      response: { status: 500, data: { message: "Reviews down" } },
    });
    renderReviews();

    expect(await screen.findByText("Reviews down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByText("Reviews unavailable")).toBeInTheDocument();
    expect(screen.queryByText("No reviews yet. Be the first.")).toBeNull();
    expect(screen.queryByText(/0 reviews/)).toBeNull();

    api.get.mockResolvedValue({
      data: { data: { reviews: [review], distribution: { 5: 1 } } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Great phone")).toBeInTheDocument();
    expect(screen.queryByText("Reviews down")).toBeNull();
  });

  it("uses the singular for a single review in the header", async () => {
    api.get.mockResolvedValue({
      data: { data: { reviews: [review], distribution: { 5: 1 } } },
    });
    renderReviews();

    const header = (await screen.findByRole("heading", { name: "Customer reviews" })).parentElement;
    expect(header.textContent).toMatch(/\/ 5 · 1 review(?!s)/);
  });

  it("keeps the empty copy for a successful empty review list", async () => {
    api.get.mockResolvedValue({
      data: { data: { reviews: [], distribution: {} } },
    });
    renderReviews();

    expect(await screen.findByText("No reviews yet. Be the first.")).toBeInTheDocument();
    expect(screen.queryByText("Reviews unavailable")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("announces a helpful vote failure instead of dropping it", async () => {
    api.get.mockResolvedValue({
      data: { data: { reviews: [{ ...review, helpfulCount: 2 }], distribution: { 5: 1 } } },
    });
    api.post.mockRejectedValueOnce({
      response: { status: 500, data: { message: "Vote failed" } },
    });
    renderReviews({ _id: "u1", name: "Nabhan" });

    fireEvent.click(await screen.findByRole("button", { name: "Helpful (2)" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Vote failed");
  });
});
