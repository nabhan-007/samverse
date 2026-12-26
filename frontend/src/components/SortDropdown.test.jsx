import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SortDropdown from "./SortDropdown";

const options = [
  { value: "featured", label: "Featured" },
  { value: "latest", label: "Newest first" },
];

describe("SortDropdown", () => {
  it("names the trigger with the visible selected option", () => {
    const onChange = vi.fn();
    render(<SortDropdown value="featured" options={options} onChange={onChange} />);

    const trigger = screen.getByRole("button", { name: "Sort by Featured" });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("option", { name: /Newest first/ }));

    expect(onChange).toHaveBeenCalledWith("latest");
  });

  it("updates the accessible name when the selection changes", () => {
    render(<SortDropdown value="latest" options={options} onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Sort by Newest first" })).toBeInTheDocument();
  });
});
