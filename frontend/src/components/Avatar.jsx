import { useState } from "react";
import { assetUrl } from "../api/axios";
import initials from "../utils/initials";

// One avatar everywhere: provider photo or uploaded file, initials when there
// is none or the remote image stops resolving.
export default function Avatar({
  url,
  name,
  className = "h-9 w-9",
  textClassName = "text-[11px]",
}) {
  const [broken, setBroken] = useState(false);
  const src = assetUrl(url);

  if (!src || broken) {
    return (
      <span
        className={`grid shrink-0 place-items-center rounded-full bg-slate-200 font-bold text-slate-600 ${className} ${textClassName}`}
      >
        {initials(name)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name || "Profile photo"}
      onError={() => setBroken(true)}
      className={`shrink-0 rounded-full object-cover ${className}`}
    />
  );
}
