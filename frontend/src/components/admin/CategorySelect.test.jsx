import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminApi = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../api/admin", () => ({ default: adminApi }));

import CategorySelect from "./CategorySelect";

const firstPage = Array.from({ length: 20 }, (_, i) => ({
  _id: `c${i + 1}`,
  name: `Category ${i + 1}`,
}));

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.get.mockImplementation((url, { params } = {}) => {
    if (params?.search === "Cat 51") {
      return Promise.resolve({ data: { categories: [{ _id: "c51", name: "Cat 51" }] } });
    }
    return Promise.resolve({ data: { categories: firstPage } });
  });
});

describe("CategorySelect", () => {
  it("requests page 1 with 20 results and sends the typed search after debounce", async () => {
    const onPick = vi.fn();
    render(<CategorySelect value="" onPick={onPick} />);

    await waitFor(() =>
      expect(adminApi.get).toHaveBeenCalledWith("/admin/categories", {
        params: { search: "", page: 1, limit: 20, status: "active" },
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Category, Choose category" }));
    fireEvent.change(screen.getByPlaceholderText("Search categories"), {
      target: { value: "Cat 51" },
    });

    await waitFor(
      () =>
        expect(adminApi.get).toHaveBeenCalledWith("/admin/categories", {
          params: { search: "Cat 51", page: 1, limit: 20, status: "active" },
        }),
      { timeout: 1500 },
    );
  });

  it("finds and picks a category beyond the first 50", async () => {
    const onPick = vi.fn();
    function Harness() {
      const [value, setValue] = useState("");
      return (
        <CategorySelect
          value={value}
          onPick={(id) => {
            onPick(id);
            setValue(id);
          }}
        />
      );
    }
    render(<Harness />);
    await screen.findByRole("button", { name: "Category, Choose category" });

    fireEvent.click(screen.getByRole("button", { name: "Category, Choose category" }));
    fireEvent.change(screen.getByPlaceholderText("Search categories"), {
      target: { value: "Cat 51" },
    });

    const result = await screen.findByRole("button", { name: "Cat 51" }, { timeout: 1500 });
    fireEvent.click(result);

    expect(onPick).toHaveBeenCalledWith("c51");
    expect(screen.getByRole("button", { name: "Category, Cat 51" })).toHaveTextContent("Cat 51");
    expect(screen.queryByPlaceholderText("Search categories")).toBeNull();
  });

  it("keeps showing the selected category name when it is not in the current results", async () => {
    adminApi.get.mockResolvedValue({ data: { categories: [] } });
    render(<CategorySelect value="c51" selectedLabel="Cat 51" onPick={vi.fn()} />);

    await waitFor(() => expect(adminApi.get).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Category, Cat 51" })).toHaveTextContent("Cat 51");
  });
});
