import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { setToastListener } from "../utils/toast";

// Portaled above the modal layer (z-50/z-60), so a failure inside a dialog is
// still readable.
export default function ToastHost() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    setToastListener((item) => {
      setItems((list) => [...list.slice(-2), item]);
      setTimeout(
        () => setItems((list) => list.filter((one) => one.id !== item.id)),
        5000,
      );
    });
    return () => setToastListener(() => {});
  }, []);

  if (!items.length) return null;

  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-4 top-4 z-[80] flex flex-col items-center gap-2"
      role="status"
      aria-live="polite"
    >
      {items.map((item) => (
        <p
          key={item.id}
          className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          {item.message}
        </p>
      ))}
    </div>,
    document.body,
  );
}
