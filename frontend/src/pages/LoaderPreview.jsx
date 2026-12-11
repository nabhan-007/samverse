import { useState } from "react";
import RouteLoader from "../components/RouteLoader";

// Dev only: renders the shipped route loader at the sizes it is used at.
// Not linked from anywhere; open /loader-preview.
export default function LoaderPreview() {
  const [run, setRun] = useState(0);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Dev preview
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">
        Route loader
      </h1>
      <p className="mt-2 max-w-xl text-sm text-slate-600">
        The component the router actually uses. Shot below is 240px, 160px, and
        the 56px it renders at while a page loads.
      </p>

      <button
        type="button"
        onClick={() => setRun((n) => n + 1)}
        className="mt-5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark"
      >
        Replay
      </button>

      <div key={run} className="mt-8 flex flex-wrap items-end gap-8">
        <RouteLoader className="h-60 w-60" />
        <RouteLoader className="h-40 w-40" />
        <RouteLoader className="h-14 w-14" />
      </div>
    </div>
  );
}
