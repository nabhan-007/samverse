import Logo from "./Logo";

// Route fallback. The mark breathes, and the words only appear if the page
// chunk is slow, so a fast route change never flashes text.
export default function LogoLoader() {
  return (
    <div className="grid place-items-center gap-4 py-24">
      <span role="status" aria-live="polite" className="sr-only">
        Loading page
      </span>
      <span className="logo-loader" aria-hidden="true">
        <Logo className="h-14 w-14" />
      </span>
      <span aria-hidden="true" className="logo-loader-text text-sm text-slate-500">
        Loading page…
      </span>
    </div>
  );
}
