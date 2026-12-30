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

  it("opens from the keyboard and moves focus with arrows, Home, End and Escape", () => {
    render(<SortDropdown value="featured" options={options} onChange={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Sort by Featured" });

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const featured = screen.getByRole("option", { name: /Featured/ });
    const latest = screen.getByRole("option", { name: /Newest first/ });
    expect(featured).toHaveFocus();

    fireEvent.keyDown(featured, { key: "ArrowDown" });
    expect(latest).toHaveFocus();
    fireEvent.keyDown(latest, { key: "Home" });
    expect(featured).toHaveFocus();
    fireEvent.keyDown(featured, { key: "End" });
    expect(latest).toHaveFocus();
    fireEvent.keyDown(latest, { key: "Escape" });

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("selects the focused option with Enter and returns focus to the trigger", () => {
    const onChange = vi.fn();
    render(<SortDropdown value="featured" options={options} onChange={onChange} />);
    const trigger = screen.getByRole("button", { name: "Sort by Featured" });

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("option", { name: /Featured/ }), { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: /Newest first/ })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("option", { name: /Newest first/ }), { key: "Enter" });

    expect(onChange).toHaveBeenCalledWith("latest");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger).toHaveFocus();
  });
});
