import { MARK_PATH } from "./Logo";

// The mark's ribbon folds away and a figure-eight traces in its place. Two idle
// characters: "flow" runs a bright dash around the loop, "breathe" pulses it.
const INFINITY =
  "M16 16 C11 7 5 7.5 5 16 C5 24.5 11 25 16 16 C21 7 27 7.5 27 16 C27 24.5 21 25 16 16 Z";

export default function InfinityLoader({
  mode = "flow",
  className = "h-14 w-14",
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-mode={mode}
    >
      <rect width="32" height="32" rx="16" fill="#0055FF" />

      <g className="inf-mark">
        <path d={MARK_PATH} fill="white" />
      </g>

      <path
        className={`inf-base${mode === "breathe" ? " inf-base-pulse" : ""}`}
        d={INFINITY}
        pathLength="1"
        fill="none"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {mode === "flow" && (
        <path
          className="inf-flow"
          d={INFINITY}
          pathLength="1"
          fill="none"
          stroke="white"
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
