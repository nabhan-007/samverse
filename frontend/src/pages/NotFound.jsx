import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <p className="text-6xl font-bold tracking-tight text-brand">404</p>
      <h1 className="mt-4 text-2xl font-bold text-ink md:text-3xl">This page wandered off</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-500">
        The page you are looking for does not exist or may have moved. Head back home or browse the latest Galaxy devices.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/" className="inline-flex h-11 items-center rounded-lg bg-brand px-6 text-sm font-semibold text-white hover:bg-brand-dark">Go home</Link>
        <Link to="/products" className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-700 hover:bg-slate-50">Browse products</Link>
      </div>
    </div>
  );
}
