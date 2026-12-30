import { createRef } from "react";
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

  it("skips hidden, aria-hidden and disabled-fieldset controls in the trap", () => {
    function EdgePanel() {
      const ref = useDialog(() => {});
      return (
        <div ref={ref} tabIndex={-1} data-testid="panel">
          <button type="button" hidden>
            hidden first
          </button>
          <button type="button" style={{ display: "none" }}>
            display none
          </button>
          <button type="button" style={{ visibility: "hidden" }}>
            visibility hidden
          </button>
          <fieldset disabled>
            <button type="button">fieldset disabled</button>
          </fieldset>
          <button type="button" data-testid="first">
            first
          </button>
          <button type="button" data-testid="last">
            last
          </button>
          <button type="button" aria-hidden="true">
            aria hidden
          </button>
        </div>
      );
    }
    render(<EdgePanel />);
    const first = screen.getByTestId("first");
    const last = screen.getByTestId("last");

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("pulls focus into the panel when Tab is pressed from outside", () => {
    function TwoButtonPanel() {
      const ref = useDialog(() => {});
      return (
        <div ref={ref} tabIndex={-1} data-testid="panel">
          <button type="button" data-testid="first">
            first
          </button>
          <button type="button" data-testid="last">
            last
          </button>
        </div>
      );
    }
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    render(<TwoButtonPanel />);

    outside.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("first"));

    outside.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByTestId("last"));
    outside.remove();
  });

  it("skips returning focus to the opener when restore is suppressed", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const control = createRef(false);
    function SuppressingPanel({ suppressRestore }) {
      const panelRef = useDialog(() => {}, true, suppressRestore);
      return (
        <div ref={panelRef} tabIndex={-1} data-testid="panel">
          <button type="button">inside</button>
        </div>
      );
    }
    const { unmount } = render(<SuppressingPanel suppressRestore={control} />);
    control.current = true;

    unmount();

    expect(document.activeElement).not.toBe(opener);
    opener.remove();
  });
});
