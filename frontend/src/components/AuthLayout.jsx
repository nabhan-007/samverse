import { useEffect, useState } from "react";
import { assetUrl } from "../api/axios";
import { getHome } from "../api/home";

const TRUST_POINTS = [
  "Cash on delivery on every product",
  "Cart and wishlist follow you after sign-in",
  "Offers applied right in your cart",
];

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

  return (
    <section className="grid flex-1 lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-[#080d1c] lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(90%_80%_at_12%_8%,rgba(26,68,214,0.42),transparent_58%),radial-gradient(70%_60%_at_92%_96%,rgba(26,68,214,0.22),transparent_60%),linear-gradient(160deg,#0b1226_0%,#080d1c_55%,#050811_100%)]" />
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
          aria-hidden="true"
        />

        <div className="relative flex h-full flex-col justify-between gap-6 p-8 xl:p-12">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-blue-300/90">
              Galaxy · Tablets · Wearables
            </p>
            <h2 className="mt-3 whitespace-pre-line text-4xl font-bold leading-[1.08] tracking-tight text-white xl:text-5xl">
              {headline || "Welcome back\nto Samverse"}
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300/80">
              Your cart, wishlist, and addresses stay with you after sign-in, on this device and the next.
            </p>
          </div>

          <div className="flex items-center gap-6">
            {hero?.images?.[0] ? (
              <>
                <div className="grid h-52 w-44 shrink-0 place-items-center rounded-3xl bg-gradient-to-br from-white/15 to-white/[0.04] p-4 ring-1 ring-white/10 xl:h-60 xl:w-52">
                  <img
                    src={assetUrl(hero.images[0].url)}
                    alt={hero.name}
                    className="max-h-full w-full object-contain drop-shadow-[0_18px_24px_rgba(0,0,0,0.4)]"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-300/80">
                    Featured
                  </p>
                  <p className="mt-1 text-xl font-semibold tracking-tight text-white xl:text-2xl">
                    {hero.name}
                  </p>
                </div>
              </>
            ) : (
              <div className="h-52 w-full max-w-md animate-pulse rounded-3xl bg-white/[0.06]" aria-hidden="true" />
            )}
          </div>

          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {TRUST_POINTS.map((point) => (
              <li key={point} className="flex items-center gap-2 text-[13px] text-slate-300/85">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-300">
                  <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex items-center justify-center bg-[#f4f7fd] px-4 py-3 sm:px-6 sm:py-3">
        <div
          className={`w-full ${wide ? "max-w-[520px]" : "max-w-[460px]"} rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]`}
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
