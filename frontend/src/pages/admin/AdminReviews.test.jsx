import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminApi = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));

vi.mock("../../api/admin", () => ({ default: adminApi, clearAdmin: vi.fn() }));
vi.mock("../../api/axios", () => ({ assetUrl: (path) => path }));
vi.mock("../../components/admin/AdminShell", () => ({
  default: ({ children }) => <div>{children}</div>,
}));

import AdminReviews from "./AdminReviews";

const review = (overrides = {}) => ({
  _id: "r1",
  title: "Great phone",
  rating: 5,
  body: "Loved it.",
  status: "approved",
  userName: "Asha",
  productName: "Galaxy S",
  createdAt: "2026-01-01T00:00:00.000Z",
  images: [],
  ...overrides,
});

const pageOf = (reviews, { page = 1, totalPages = 1, total = reviews.length } = {}) => ({
  data: {
    data: {
      reviews,
      pagination: { page, limit: 10, total, totalPages },
    },
  },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AdminReviews", () => {
  it("shows a loader while reviews load", async () => {
    let resolve;
    adminApi.get.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    render(<AdminReviews />);

    expect(screen.getByText("Loading reviews…")).toBeInTheDocument();
    resolve(pageOf([review()]));
    expect(await screen.findByText("Great phone")).toBeInTheDocument();
    expect(screen.queryByText("Loading reviews…")).toBeNull();
  });

  it("renders review photos in the moderation list", async () => {
    adminApi.get.mockResolvedValue(
      pageOf([
        review({
          images: [{ url: "/uploads/reviews/photo.jpg", publicId: "review-photo-1" }],
        }),
      ]),
    );
    const { container } = render(<AdminReviews />);

    expect(await screen.findByText("Great phone")).toBeInTheDocument();
    const image = container.querySelector('img[src="/uploads/reviews/photo.jpg"]');
    expect(image).toBeTruthy();
    expect(image.closest("a")).toHaveAttribute("href", "/uploads/reviews/photo.jpg");
  });

  it("refetches once per moderation and uses past-tense notices", async () => {
    let current = review({ status: "approved" });
    adminApi.get.mockImplementation(() => Promise.resolve(pageOf([current])));
    adminApi.patch.mockImplementation((url) => {
      current = { ...current, status: url.endsWith("/approve") ? "approved" : "rejected" };
      return Promise.resolve({ data: { success: true } });
    });
    render(<AdminReviews />);

    expect(await screen.findByText("Great phone")).toBeInTheDocument();
    expect(adminApi.get).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(await screen.findByText("Review rejected")).toBeInTheDocument();
    await waitFor(() => expect(adminApi.get).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Approve" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("Review approved")).toBeInTheDocument();
    await waitFor(() => expect(adminApi.get).toHaveBeenCalledTimes(3));
    expect(adminApi.get).toHaveBeenCalledTimes(3);
  });

  it("clamps to the previous page after moderating the last item on the last page", async () => {
    const first = review({ _id: "r1", title: "Page one review" });
    const second = review({ _id: "r2", title: "Page two review", status: "approved" });
    let moderated = false;
    adminApi.get.mockImplementation((url, { params }) => {
      if (params.page === 2) {
        if (moderated) return Promise.resolve(pageOf([], { page: 2, totalPages: 1, total: 1 }));
        return Promise.resolve(pageOf([second], { page: 2, totalPages: 2, total: 11 }));
      }
      return Promise.resolve(
        pageOf([first], { page: 1, totalPages: moderated ? 1 : 2, total: moderated ? 1 : 11 }),
      );
    });
    adminApi.patch.mockImplementation(() => {
      moderated = true;
      return Promise.resolve({ data: { success: true } });
    });
    render(<AdminReviews />);

    expect(await screen.findByText("Page one review")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page two review")).toBeInTheDocument();
    expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reviews", {
      params: { status: "approved", page: 2, limit: 10, search: "" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(await screen.findByText("Review rejected")).toBeInTheDocument();
    expect(await screen.findByText("Page one review")).toBeInTheDocument();
    await waitFor(() =>
      expect(adminApi.get).toHaveBeenLastCalledWith("/admin/reviews", {
        params: { status: "approved", page: 1, limit: 10, search: "" },
      }),
    );
    expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
    expect(screen.queryByText("No approved reviews")).toBeNull();
  });
});
