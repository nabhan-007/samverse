import { Link } from "react-router-dom";

export default function ServerError() {
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-600">Server hiccup</span>
      <p className="mt-4 text-6xl font-bold tracking-tight text-brand">500</p>
      <h1 className="mt-4 text-2xl font-bold text-ink md:text-3xl">Something broke on our side</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-500">
        The page hit an unexpected error. Reloading usually fixes it. If it keeps happening, come back in a few minutes.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-11 items-center rounded-lg bg-brand px-6 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          Try again
        </button>
        <Link to="/" className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-700 hover:bg-slate-50">Go home</Link>
      </div>
    </div>
  );
}
