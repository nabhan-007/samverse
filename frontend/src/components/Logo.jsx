import { useId } from "react";

// The Samverse mark: a white route on a blue disc. Decorative. The wordmark
// next to it carries the name.
export const MARK_PATH =
  "M10.125 22.6667L6.41667 16L10.1667 9.33337H13.5L9.75 16L11.9167 19.875L18.4167 9.33337H21.8333L25.5833 16L21.8333 22.6667H18.5L22.25 16L20.0833 12.1667L13.625 22.6667H10.125V22.6667";

// The loop the loader animates, in the loader's 100-unit space. The mark here
// is scaled 0.32 to sit back inside the 32-unit box.
export const MARK_LEG = "M37 29.2L25.3 50L37.1 70.8L62.9 29.2L74.7 50L63 70.8";
export const RETURN_LEG = "M63 70.8L37 29.2";

export default function Logo({ className = "h-9 w-9" }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ribbon = `logo-ribbon-${uid}`;
  const under = `logo-under-${uid}`;

  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* Hovering the brand link runs the loader's light across the mark. The
          base fades to the loader's 30% so the white comet has contrast. */}
      <style>{`
        .logo-base{transition:opacity .18s ease}
        .logo-light{opacity:0;transition:opacity .18s ease}
        .logo-run{stroke-linecap:round;stroke-linejoin:round}
        .logo-mark-glow{animation-delay:-898ms}
        .logo-mark-mid{animation-delay:-959ms}
        .logo-mark-core{animation-delay:-1082ms}
        .logo-return-glow{animation-delay:-1205ms}
        .logo-return-mid{animation-delay:-37ms}
        .logo-return-core{animation-delay:-160ms}
        .brand-link:hover .logo-base,.brand-link:focus-visible .logo-base{opacity:.3}
        .brand-link:hover .logo-light,.brand-link:focus-visible .logo-light{opacity:1}
        .brand-link:hover .logo-light .logo-run,.brand-link:focus-visible .logo-light .logo-run{
          animation-name:logo-travel;
          animation-duration:1230ms;
          animation-timing-function:linear;
          animation-iteration-count:infinite;
        }
        @keyframes logo-travel{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
        @media (prefers-reduced-motion: reduce){
          .logo-light{display:none}
          .brand-link:hover .logo-base,.brand-link:focus-visible .logo-base{opacity:1}
        }
      `}</style>

      <rect width="32" height="32" rx="16" fill="#0055FF" />
      <path className="logo-base" d={MARK_PATH} fill="white" />

      <g className="logo-light" transform="scale(0.32)">
        <defs>
          <clipPath id={ribbon}>
            <path d={MARK_PATH} transform="scale(3.125)" />
          </clipPath>
          {/* Same rule as the loader: the return light only shows on the mark
              and under its two flat ends. */}
          <mask
            id={under}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="100"
            height="100"
          >
            <rect x="0" y="0" width="100" height="100" fill="#FFFFFF" />
            <path d={MARK_PATH} transform="scale(3.125)" fill="#000000" />
            <circle cx="37" cy="29.2" r="4.4" fill="#000000" />
            <circle cx="63" cy="70.8" r="4.4" fill="#000000" />
          </mask>
        </defs>

        <g mask={`url(#${under})`}>
          <path
            className="logo-run logo-return-glow"
            d={RETURN_LEG}
            pathLength={25}
            stroke="#FFFFFF"
            strokeWidth={8.6}
            strokeDasharray="30 70"
            opacity={0.16}
            fill="none"
          />
          <path
            className="logo-run logo-return-mid"
            d={RETURN_LEG}
            pathLength={25}
            stroke="#FFFFFF"
            strokeWidth={8}
            strokeDasharray="20 80"
            opacity={0.45}
            fill="none"
          />
          <path
            className="logo-run logo-return-core"
            d={RETURN_LEG}
            pathLength={25}
            stroke="#FFFFFF"
            strokeWidth={7}
            strokeDasharray="12 88"
            fill="none"
          />
        </g>

        <g clipPath={`url(#${ribbon})`}>
          <path
            className="logo-run logo-mark-glow"
            d={MARK_LEG}
            pathLength={75}
            stroke="#FFFFFF"
            strokeWidth={8.6}
            strokeDasharray="30 70"
            opacity={0.16}
            fill="none"
          />
          <path
            className="logo-run logo-mark-mid"
            d={MARK_LEG}
            pathLength={75}
            stroke="#FFFFFF"
            strokeWidth={8}
            strokeDasharray="20 80"
            opacity={0.45}
            fill="none"
          />
          <path
            className="logo-run logo-mark-core"
            d={MARK_LEG}
            pathLength={75}
            stroke="#FFFFFF"
            strokeWidth={7}
            strokeDasharray="12 88"
            fill="none"
          />
        </g>
      </g>
    </svg>
  );
}
