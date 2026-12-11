import { useId } from "react";
import { MARK_PATH } from "./Logo";

// The mark is one leg of a closed route. A light runs the whole loop: along the
// mark, then across the blue disc on a return leg with no track under it, diving
// under the long diagonal. Three dash layers on the mark make one comet.
const MARK_LEG = "M37 29.2L25.3 50L37.1 70.8L62.9 29.2L74.7 50L63 70.8";
const RETURN_LEG = "M63 70.8L37 29.2";

// pathLength 75/25 mirrors the real leg lengths (144.5 and 49.1), so one dash
// pace covers both legs and the hand-off at each junction has no seam.
export default function RouteLoader({ className = "h-14 w-14" }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ribbon = `rl-ribbon-${uid}`;
  const disc = `rl-disc-${uid}`;
  const under = `rl-under-${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <style>{`
        .rl-run{stroke-linecap:round;stroke-linejoin:round;animation:rl-travel 1230ms linear infinite}
        @keyframes rl-travel{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
        .rl-mark-glow{stroke-width:8.6;stroke-dasharray:30 70;opacity:.16;animation-delay:-898ms}
        .rl-mark-mid{stroke-width:8;stroke-dasharray:20 80;opacity:.45;animation-delay:-959ms}
        .rl-mark-core{stroke-width:7;stroke-dasharray:12 88;animation-delay:-1082ms}
        .rl-return-glow{stroke-width:8.6;stroke-dasharray:30 70;opacity:.16;animation-delay:-1205ms}
        .rl-return-mid{stroke-width:8;stroke-dasharray:20 80;opacity:.45;animation-delay:-37ms}
        .rl-return-core{stroke-width:7;stroke-dasharray:12 88;animation-delay:-160ms}
        @media (prefers-reduced-motion: reduce){
          .rl-run{display:none}
          .rl-base{opacity:1}
        }
      `}</style>

      <defs>
        <clipPath id={ribbon}>
          <path d={MARK_PATH} transform="scale(3.125)" />
        </clipPath>
        <clipPath id={disc}>
          <circle cx="50" cy="50" r="48" />
        </clipPath>
        {/* only the return light is cut by the diagonal, so it reads as passing
            under the mark */}
        <mask
          id={under}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="100"
          height="100"
        >
          <rect x="0" y="0" width="100" height="100" fill="#FFFFFF" />
          <path
            d="M37.1 70.8L62.9 29.2"
            stroke="#000000"
            strokeWidth="9.4"
            fill="none"
          />
        </mask>
      </defs>

      <circle cx="50" cy="50" r="48" fill="#0055FF" />

      {/* The base is the real mark, not a stroked centreline, so it matches the
          logo at every size. */}
      <path
        className="rl-base"
        d={MARK_PATH}
        transform="scale(3.125)"
        fill="#FFFFFF"
        opacity={0.3}
      />

      <g clipPath={`url(#${disc})`} mask={`url(#${under})`}>
        <path
          className="rl-run rl-return-glow"
          d={RETURN_LEG}
          pathLength={25}
          stroke="#FFFFFF"
          fill="none"
        />
        <path
          className="rl-run rl-return-mid"
          d={RETURN_LEG}
          pathLength={25}
          stroke="#FFFFFF"
          fill="none"
        />
        <path
          className="rl-run rl-return-core"
          d={RETURN_LEG}
          pathLength={25}
          stroke="#FFFFFF"
          fill="none"
        />
      </g>

      {/* Widths stay inside the 9.1-wide ribbon with round caps, so the sharp
          tips are rounded by the stroke instead of being clipped flat. */}
      <g clipPath={`url(#${ribbon})`}>
        <path
          className="rl-run rl-mark-glow"
          d={MARK_LEG}
          pathLength={75}
          stroke="#FFFFFF"
          fill="none"
        />
        <path
          className="rl-run rl-mark-mid"
          d={MARK_LEG}
          pathLength={75}
          stroke="#FFFFFF"
          fill="none"
        />
        <path
          className="rl-run rl-mark-core"
          d={MARK_LEG}
          pathLength={75}
          stroke="#FFFFFF"
          fill="none"
        />
      </g>
    </svg>
  );
}
