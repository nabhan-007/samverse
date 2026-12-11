import { useState } from "react";
import InfinityLoader from "../components/InfinityLoader";
import LogoLoader from "../components/LogoLoader";

// Dev preview for route loaders. Not linked from anywhere; open
// /loader-preview to watch them on demand.
export default function LoaderPreview() {
  const [run, setRun] = useState(0);

  const variants = [
    {
      key: "current",
      title: "Current",
      note: "The mark breathes. Words fade in if the wait passes 700ms.",
      render: () => <LogoLoader />,
    },
    {
      key: "flow",
      title: "Infinity, flow",
      note: "The mark folds away, the figure-eight traces in, then a bright dash runs the loop.",
      render: () => <InfinityLoader mode="flow" />,
    },
    {
      key: "breathe",
      title: "Infinity, breathe",
      note: "Same fold, then the finished figure-eight pulses in place.",
      render: () => <InfinityLoader mode="breathe" />,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Dev preview
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">Route loader</h1>
      <p className="mt-2 text-sm text-slate-600">
        Shown while a page chunk is downloading. Blue disc stays put in every
        variant. The fold and trace take 900ms, so a fast route change still
        catches the start of the movement.
      </p>

      <button
        type="button"
        onClick={() => setRun((n) => n + 1)}
        className="mt-5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark"
      >
        Replay
      </button>

      <div key={run} className="mt-6 grid gap-4 sm:grid-cols-3">
        {variants.map((v) => (
          <div
            key={v.key}
            className="flex flex-col rounded-2xl border border-slate-200 bg-white"
          >
            <div className="grid flex-1 place-items-center px-4 py-8">
              {v.render()}
            </div>
            <div className="border-t border-slate-100 px-4 py-3">
              <p className="text-sm font-semibold text-slate-900">{v.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {v.note}
              </p>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-6 text-sm text-slate-500">
        To see it for real, hard reload with the network throttled, then open any
        lazy route such as /cart.
      </p>
    </div>
  );
}
