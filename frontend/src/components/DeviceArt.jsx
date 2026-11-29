import { useId } from "react";

// Stylised device art. No photo assets exist in the Figma export folder, so the
// cards draw the hardware as SVG instead of hotlinking product images.
export default function DeviceArt({ kind = "phone", className = "" }) {
  const uid = useId().replace(/:/g, "");
  const body = `body-${uid}`;
  const screen = `screen-${uid}`;
  const defs = (
    <defs>
      <linearGradient id={body} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4a5462" />
        <stop offset="1" stopColor="#11161e" />
      </linearGradient>
      <linearGradient id={screen} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#16233d" />
        <stop offset="0.6" stopColor="#080c14" />
        <stop offset="1" stopColor="#1d3159" />
      </linearGradient>
    </defs>
  );

  if (kind === "fold") {
    return (
      <svg viewBox="0 0 260 300" className={className} role="img" aria-label="Foldable phone">
        {defs}
        <rect x="14" y="26" width="112" height="256" rx="18" fill={`url(#${body})`} />
        <rect x="22" y="34" width="96" height="240" rx="12" fill={`url(#${screen})`} />
        <rect x="134" y="38" width="112" height="232" rx="18" fill={`url(#${body})`} />
        <rect x="142" y="46" width="96" height="216" rx="12" fill={`url(#${screen})`} />
        <rect x="124" y="30" width="12" height="248" rx="6" fill="#2b3340" />
      </svg>
    );
  }

  if (kind === "tablet") {
    return (
      <svg viewBox="0 0 320 240" className={className} role="img" aria-label="Tablet">
        {defs}
        <rect x="6" y="8" width="308" height="224" rx="20" fill={`url(#${body})`} />
        <rect x="15" y="17" width="290" height="206" rx="13" fill={`url(#${screen})`} />
        <circle cx="160" cy="225" r="3" fill="#0b0f16" />
      </svg>
    );
  }

  if (kind === "watch") {
    return (
      <svg viewBox="0 0 200 280" className={className} role="img" aria-label="Smartwatch">
        {defs}
        <rect x="70" y="0" width="60" height="86" rx="12" fill="#2b3340" />
        <rect x="70" y="194" width="60" height="86" rx="12" fill="#2b3340" />
        <rect x="38" y="64" width="124" height="152" rx="38" fill={`url(#${body})`} />
        <rect x="49" y="75" width="102" height="130" rx="29" fill={`url(#${screen})`} />
        <circle cx="100" cy="140" r="30" fill="none" stroke="#3f6bff" strokeWidth="4" opacity="0.85" />
        <circle cx="100" cy="140" r="4" fill="#3f6bff" />
      </svg>
    );
  }

  if (kind === "buds") {
    return (
      <svg viewBox="0 0 280 220" className={className} role="img" aria-label="Earbuds">
        {defs}
        <rect x="40" y="44" width="200" height="52" rx="24" fill="#2a323d" />
        <rect x="40" y="78" width="200" height="112" rx="26" fill={`url(#${body})`} />
        <ellipse cx="110" cy="118" rx="27" ry="35" fill="#151a22" />
        <ellipse cx="170" cy="118" rx="27" ry="35" fill="#151a22" />
        <circle cx="110" cy="104" r="7" fill="#3f6bff" opacity="0.75" />
        <circle cx="170" cy="104" r="7" fill="#3f6bff" opacity="0.75" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 160 300" className={className} role="img" aria-label="Smartphone">
      {defs}
      <rect x="10" y="4" width="140" height="292" rx="28" fill={`url(#${body})`} />
      <rect x="17" y="11" width="126" height="278" rx="23" fill={`url(#${screen})`} />
      <rect x="62" y="18" width="36" height="7" rx="3.5" fill="#0b0f16" />
      <rect x="34" y="56" width="66" height="9" rx="4.5" fill="#3f6bff" opacity="0.75" />
      <rect x="34" y="74" width="46" height="9" rx="4.5" fill="#2a3a5c" opacity="0.9" />
      <rect x="34" y="98" width="92" height="56" rx="10" fill="#16233d" opacity="0.85" />
      <rect x="34" y="166" width="92" height="56" rx="10" fill="#16233d" opacity="0.55" />
    </svg>
  );
}
