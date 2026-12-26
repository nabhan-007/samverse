import { useEffect, useState } from "react";
import { assetUrl } from "../api/axios";
import { getHome } from "../api/home";

const TRUST_POINTS = [
  "Cash on delivery on every product",
  "Cart and wishlist stay in sync after sign-in",
  "Coupons applied right in your cart",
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
    <section className="grid flex-1 lg:grid-cols-2">
      <div className="relative hidden min-h-[560px] overflow-hidden lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(120%_120%_at_20%_0%,#3a3f4b_0%,#17181c_55%,#0b0b0d_100%)]" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <div>
            <h2 className="whitespace-pre-line text-5xl font-bold leading-[1.08] tracking-tight text-white xl:text-6xl">
              {headline || "Welcome back\nto Samverse"}
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/70">
              Your cart, wishlist, and coupons follow you after sign-in, on this device and the next.
            </p>
          </div>

          <div className="my-8">
            {hero?.images?.[0] ? (
              <div className="max-w-md rounded-3xl bg-white p-5 shadow-2xl">
                <img src={assetUrl(hero.images[0].url)} alt={hero.name} className="h-64 w-full object-contain" />
                <p className="mt-3 text-center text-sm font-semibold text-ink">{hero.name}</p>
              </div>
            ) : (
              <div className="h-64 max-w-md animate-pulse rounded-3xl bg-white/10" aria-hidden="true" />
            )}
          </div>

          <ul className="space-y-2.5">
            {TRUST_POINTS.map((point) => (
              <li key={point} className="flex items-center gap-2.5 text-sm text-white/85">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-emerald-400" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                {point}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex items-center justify-center bg-[#f4f7fd] px-4 py-8 sm:px-6 sm:py-10 lg:py-8">
        <div
          className={`w-full ${wide ? "max-w-[560px]" : "max-w-[500px]"} rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:rounded-3xl sm:p-8`}
        >
          <h1 className="text-center text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 text-center text-[15px] text-slate-500">{subtitle}</p>
          )}
          {children}
        </div>
      </div>
    </section>
  );
}
