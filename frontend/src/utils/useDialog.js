import { useEffect, useRef } from "react";

const isHidden = (element, boundary) => {
  for (let node = element; node && node !== boundary; node = node.parentElement) {
    if (
      node.hidden ||
      node.getAttribute("aria-hidden") === "true" ||
      (node.tagName === "FIELDSET" && node.disabled)
    ) {
      return true;
    }
    const style = window.getComputedStyle(node);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      return true;
    }
  }
  return false;
};

// Shared behaviour for overlay panels: Escape closes, focus starts inside the
// panel, and the element that opened it gets focus back on close. Pass a ref
// as suppressRestore to skip the return when navigation should own focus.
export default function useDialog(onClose, active = true, suppressRestore) {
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
      if (event.key === "Escape") {
        close.current?.();
        return;
      }
      if (event.key !== "Tab" || !ref.current) return;
      const focusable = Array.from(
        ref.current.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]'),
      ).filter(
        (element) =>
          !element.disabled &&
          element.tabIndex >= 0 &&
          !isHidden(element, ref.current),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        ref.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (!ref.current.contains(current) || current === ref.current) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && current === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const suppress = suppressRestore?.current === true;
      if (suppressRestore) suppressRestore.current = false;
      if (!suppress && previous instanceof HTMLElement) previous.focus();
    };
  }, [active, suppressRestore]);

  return ref;
}
