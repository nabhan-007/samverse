import { useEffect, useRef } from "react";

// Shared behaviour for overlay panels: Escape closes, focus starts inside the
// panel, and the element that opened it gets focus back on close.
export default function useDialog(onClose, active = true) {
  const ref = useRef(null);
  const close = useRef(onClose);

  // Callers pass inline arrows, so the ref is refreshed after each render
  // instead of in the keydown handler's dependency list.
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!active) return undefined;
    const previous = document.activeElement;
    ref.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") close.current?.();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [active]);

  return ref;
}
