import { useState } from "react";
import LogoLoader from "../components/LogoLoader";

// Dev preview for the route fallback. Not linked from anywhere; open
// /loader-preview to watch it on demand.
export default function LoaderPreview() {
  const [run, setRun] = useState(0);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Dev preview
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">Route loader</h1>
      <p className="mt-2 text-sm text-slate-600">
        This is what the router shows while a page chunk is downloading. The mark
        breathes; the words fade in only if the wait passes 700ms, so a fast
        route change never flashes text.
      </p>

      <div
        key={run}
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-6"
      >
        <LogoLoader />
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setRun((n) => n + 1)}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark"
        >
          Replay
        </button>
        <span className="text-sm text-slate-500">
          {run === 0 ? "First run" : `Run ${run + 1}`}
        </span>
      </div>

      <dl className="mt-8 divide-y divide-slate-100 border-y border-slate-100 text-sm">
        {[
          ["Mark", "Opacity 0.45 to 1 and scale 0.96 to 1, 1.4s, loops"],
          ["Words", "Fade in at 700ms, 200ms"],
          ["Reduced motion", "Both animations off, mark and words fully visible"],
          ["Where it appears", "Inside the shell, below the header, so the page keeps its frame"],
        ].map(([k, v]) => (
          <div key={k} className="flex gap-4 py-3">
            <dt className="w-36 shrink-0 font-medium text-slate-900">{k}</dt>
            <dd className="text-slate-600">{v}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-6 text-sm text-slate-500">
        To see it for real, hard reload with the network throttled, then open any
        lazy route such as /cart.
      </p>
    </div>
  );
}
