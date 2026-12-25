import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import useDialog from "./useDialog";

function Panel({ onClose, active = true }) {
  const ref = useDialog(onClose, active);
  return (
    <div ref={ref} tabIndex={-1} data-testid="panel">
      <button type="button">inside</button>
    </div>
  );
}

describe("useDialog", () => {
  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<Panel onClose={onClose} />);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves focus into the panel", () => {
    render(<Panel onClose={() => {}} />);

    expect(document.activeElement).toBe(screen.getByTestId("panel"));
  });

  it("returns focus to the element that opened it", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();

    const { unmount } = render(<Panel onClose={() => {}} />);
    expect(document.activeElement).toBe(screen.getByTestId("panel"));

    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("ignores Escape while inactive", () => {
    const onClose = vi.fn();
    render(<Panel onClose={onClose} active={false} />);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps Tab focus inside the panel", () => {
    function TrapPanel() {
      const ref = useDialog(() => {});
      return (
        <div ref={ref} tabIndex={-1} data-testid="panel">
          <button type="button" data-testid="first">first</button>
          <button type="button" data-testid="last">last</button>
        </div>
      );
    }
    render(<TrapPanel />);
    const first = screen.getByTestId("first");
    const last = screen.getByTestId("last");

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});
