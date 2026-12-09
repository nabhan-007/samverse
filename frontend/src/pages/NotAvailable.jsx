import { Link } from "react-router-dom";

export default function NotAvailable({ message }) {
  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-20 text-center">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className="mx-auto h-14 w-14 text-slate-300" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M8 8l8 8M16 8l-8 8" />
      </svg>
      <h1 className="mt-5 text-2xl font-bold text-ink">Product not available</h1>
      <p className="mt-2 text-sm text-slate-600">{message || "This product is not listed right now."}</p>
      <Link to="/products" className="mt-6 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
        Continue shopping
      </Link>
    </div>
  );
}
