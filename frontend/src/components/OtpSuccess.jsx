import { useEffect } from "react";
import { Link } from "react-router-dom";
import useDialog from "../utils/useDialog";

// Success confirmation after a code check. Page mode sits inside the auth
// layout and auto-continues after a few seconds. Modal mode (onClose given)
// is for in-profile changes where the person stays on the same page.
export default function OtpSuccess({
  title,
  message,
  buttonLabel = "Go home",
  onDone,
  onClose,
  autoMs = 3000,
}) {
  const ref = useDialog(onClose, Boolean(onClose));
  useEffect(() => {
    if (!onDone) return undefined;
    const id = window.setTimeout(onDone, autoMs);
    return () => window.clearTimeout(id);
  }, [onDone, autoMs]);

  const panel = (
    <div className="text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-3xl font-bold text-emerald-600">✓</span>
      <h2 className="mt-5 text-2xl font-bold text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-500">{message}</p>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="mt-7 inline-flex h-11 items-center rounded-lg bg-brand px-6 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          {buttonLabel}
        </button>
      ) : onDone ? (
        <button
          type="button"
          onClick={onDone}
          className="mt-7 inline-flex h-11 items-center rounded-lg bg-brand px-6 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          {buttonLabel}
        </button>
      ) : (
        <Link
          to="/"
          className="mt-7 inline-flex h-11 items-center rounded-lg bg-brand px-6 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          {buttonLabel}
        </Link>
      )}
    </div>
  );

  if (!onClose) return panel;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div ref={ref} tabIndex={-1} className="relative w-full max-w-[420px] rounded-2xl bg-white p-8 shadow-xl outline-none">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:text-ink"
        >
          ✕
        </button>
        {panel}
      </div>
    </div>
  );
}
