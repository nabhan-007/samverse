import { useRef, useState } from "react";
import RouteLoader from "../components/RouteLoader";

// Dev only: renders the shipped route loader at the sizes it is used at, with
// frame controls so a specific moment of the loop can be pointed at.
const CYCLE = 1230;
const STEP = 40;

export default function LoaderPreview() {
  const stage = useRef(null);
  const [run, setRun] = useState(0);
  const [frozen, setFrozen] = useState(null);

  const animations = () => stage.current?.getAnimations({ subtree: true }) ?? [];

  const pause = () => {
    const list = animations();
    if (!list.length) return;
    const now = Math.round((list[0].currentTime ?? 0) % CYCLE);
    list.forEach((a) => {
      a.pause();
      a.currentTime = now;
    });
    setFrozen(now);
  };

  const play = () => {
    animations().forEach((a) => a.play());
    setFrozen(null);
  };

  const seek = (ms) => {
    const at = ((ms % CYCLE) + CYCLE) % CYCLE;
    animations().forEach((a) => {
      a.pause();
      a.currentTime = at;
    });
    setFrozen(at);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Dev preview
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">
        Route loader
      </h1>
      <p className="mt-2 max-w-xl text-sm text-slate-600">
        The component the router actually uses. Pause it, then step through the
        1.23s loop to land on the exact frame.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={frozen === null ? pause : play}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark"
        >
          {frozen === null ? "Pause" : "Play"}
        </button>
        <button
          type="button"
          onClick={() => seek((frozen ?? 0) - STEP)}
          disabled={frozen === null}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-40"
        >
          −40 ms
        </button>
        <button
          type="button"
          onClick={() => seek((frozen ?? 0) + STEP)}
          disabled={frozen === null}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-40"
        >
          +40 ms
        </button>
        <span className="ml-2 text-sm tabular-nums text-slate-500">
          {frozen === null ? "playing" : `${frozen} ms of ${CYCLE}`}
        </span>
        <button
          type="button"
          onClick={() => {
            setFrozen(null);
            setRun((n) => n + 1);
          }}
          className="ml-auto rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
        >
          Replay
        </button>
      </div>

      <div
        ref={stage}
        key={run}
        className="mt-8 flex flex-wrap items-end gap-8"
      >
        <RouteLoader className="h-60 w-60" />
        <RouteLoader className="h-40 w-40" />
        <RouteLoader className="h-14 w-14" />
      </div>
    </div>
  );
}
