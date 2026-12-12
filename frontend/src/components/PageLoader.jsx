import RouteLoader from "./RouteLoader";

// The same mark as the route fallback, for page and panel data.
export default function PageLoader({
  label = "Loading",
  className = "py-16",
  size = "h-12 w-12",
}) {
  return (
    <div
      className={`grid place-items-center gap-4 ${className}`}
      role="status"
      aria-live="polite"
    >
      <span aria-hidden="true">
        <RouteLoader className={size} />
      </span>
      <span className="text-sm text-slate-500">{label}…</span>
    </div>
  );
}
