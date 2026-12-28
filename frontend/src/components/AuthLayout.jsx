import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { assetUrl } from "../api/axios";
import { getHome } from "../api/home";

const TRUST_POINTS = ["Cash on delivery", "Saved addresses", "Offers in cart"];

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const ArrowIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

export default function AuthLayout({ title, subtitle, headline, wide, children }) {
  const [hero, setHero] = useState(null);

  useEffect(() => {
    let alive = true;
    getHome()
      .then(({ data }) => {
        if (alive) setHero(data.hero || null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const lines = (headline || "Welcome back\nto Samverse").split("\n");

  return (
    <section className="grid flex-1 lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-[#dce5f7] bg-[#eef3ff] lg:flex lg:flex-col">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,#f8faff_0%,#eef3ff_55%,#e7eeff_100%)]"
        />

        <div className="relative flex h-full flex-col px-10 py-9 xl:px-14 xl:py-11">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
              Galaxy · Tablets · Wearables
            </p>
            <h2 className="mt-4 text-[34px] font-bold leading-[1.06] tracking-[-0.03em] text-[#0a1738] xl:text-[40px]">
              {lines.map((line, i) => (
                <span key={i} className={`block ${i === lines.length - 1 ? "text-brand" : ""}`}>
                  {line}
                </span>
              ))}
            </h2>
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-slate-600">
              Sign in to keep your cart and wishlist on every device.
            </p>
          </div>

          <div className="relative flex flex-1 items-center justify-center py-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[350px] w-[350px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(26,68,214,0.16)_0%,rgba(26,68,214,0)_68%)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[310px] w-[310px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80"
            />
            {hero?.images?.[0] ? (
              <Link
                to={`/products/${hero._id}`}
                className="group relative flex flex-col items-center rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-4 focus-visible:ring-offset-[#eef3ff]"
              >
                <img
                  src={assetUrl(hero.images[0].url)}
                  alt={hero.name}
                  className="h-56 w-auto max-w-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.03] xl:h-64"
                />
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-white/80 backdrop-blur transition-colors group-hover:text-brand">
                  {hero.name}
                  <ArrowIcon />
                </span>
              </Link>
            ) : (
              <div className="h-56 w-56 animate-pulse rounded-full bg-white/60" aria-hidden="true" />
            )}
          </div>

          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#d5dff5] pt-5">
            {TRUST_POINTS.map((point) => (
              <li key={point} className="flex items-center gap-1.5 text-[13px] font-medium text-slate-600">
                <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand/10 text-brand">
                  <CheckIcon />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex items-center justify-center bg-[#f4f7fd] px-4 py-3 sm:px-6 sm:py-3">
        <div
          className={`w-full ${wide ? "max-w-[520px]" : "max-w-[460px]"} rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)]`}
        >
          <h1 className="text-center text-[26px] font-bold tracking-tight text-slate-900 sm:text-[28px]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-center text-sm text-slate-500">{subtitle}</p>
          )}
          {children}
        </div>
      </div>
    </section>
  );
}
