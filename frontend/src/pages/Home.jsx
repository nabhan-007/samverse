import { Link } from "react-router-dom";
import DeviceArt from "../components/DeviceArt";
import useCountdown from "../hooks/useCountdown";
import {
  hero,
  categories,
  featured,
  bestSellers,
  recentlyViewed,
  rupees,
} from "../data/products";

const Star = ({ filled }) => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill={filled ? "#f59e0b" : "#cbd5e1"}>
    <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
  </svg>
);

const Stars = ({ rating }) => (
  <span className="flex items-center gap-0.5" aria-label={`${rating} out of 5`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Star key={n} filled={n <= Math.round(rating)} />
    ))}
  </span>
);

const HeartIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
  </svg>
);

const CartIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="20.5" r="1.2" />
    <circle cx="19" cy="20.5" r="1.2" />
    <path d="M1.5 2.5h3l2.5 12.4a2 2 0 0 0 2 1.6h9a2 2 0 0 0 2-1.6L22 6H5.5" />
  </svg>
);

const categoryIcon = (kind) => {
  const common = { className: "h-6 w-6", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round" };
  if (kind === "tablet") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
        <path d="M11 18.5h2" />
      </svg>
    );
  }
  if (kind === "watch") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <rect x="7" y="6" width="10" height="12" rx="3" />
        <path d="M9 6V3h6v3M9 18v3h6v-3" />
      </svg>
    );
  }
  if (kind === "buds") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <path d="M7 4.5a3 3 0 0 0-3 3v3a3 3 0 0 0 6 0v-3a3 3 0 0 0-3-3ZM17 4.5a3 3 0 0 1 3 3v3a3 3 0 0 1-6 0v-3a3 3 0 0 1 3-3Z" />
        <path d="M7 13.5v3a3 3 0 0 0 3 3M17 13.5v3a3 3 0 0 1-3 3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" {...common}>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" />
    </svg>
  );
};

const SectionHead = ({ title }) => (
  <div className="mb-6 flex items-end justify-between">
    <h2 className="text-2xl font-semibold tracking-tight text-ink md:text-[28px]">{title}</h2>
    <button type="button" className="text-sm font-medium text-brand hover:underline">
      View All →
    </button>
  </div>
);

function ProductCard({ product }) {
  return (
    <article className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition hover:shadow-md">
      <div className="relative rounded-xl bg-[#f5f7fa] p-4">
        <button
          type="button"
          aria-label={`Add ${product.name} to wishlist`}
          className="absolute right-3 top-3 text-slate-400 hover:text-brand"
        >
          <HeartIcon />
        </button>
        <DeviceArt kind={product.art} className="mx-auto h-40 w-full max-w-[180px]" />
      </div>

      <div className="flex flex-1 flex-col px-1 pt-4">
        <h3 className="text-[17px] font-semibold leading-snug text-ink">{product.name}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-slate-500">{product.tagline}</p>
        <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <Stars rating={product.rating} />
          <span className="font-medium text-slate-700">{product.rating}</span>
          <span>({product.reviews})</span>
        </div>
        <div className="mt-auto flex items-center justify-between pt-3">
          <span className="text-lg font-bold text-ink">{rupees(product.price)}</span>
          <button
            type="button"
            aria-label={`Add ${product.name} to cart`}
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-brand hover:text-brand"
          >
            <CartIcon />
          </button>
        </div>
      </div>
    </article>
  );
}

const secondsToMidnight = () => {
  const now = new Date();
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  return Math.floor((end - now) / 1000);
};

const pad = (n) => String(n).padStart(2, "0");

export default function Home() {
  const [left] = useCountdown(secondsToMidnight());
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const seconds = left % 60;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 md:px-12 md:py-8">
      {/* Hero */}
      <section className="grid items-center gap-8 rounded-3xl bg-[#eef2f8] p-6 md:grid-cols-2 md:p-10">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
            {hero.badge}
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-[1.1] tracking-tight text-ink md:text-6xl">
            {hero.title}
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-slate-600">{hero.copy}</p>
          <div className="mt-6 flex items-baseline gap-3">
            <span className="text-3xl font-bold text-ink">{rupees(hero.price)}</span>
            <span className="text-lg text-slate-400 line-through">{rupees(hero.mrp)}</span>
          </div>
          <a
            href="#featured"
            className="mt-7 inline-flex h-11 items-center rounded-lg bg-brand px-7 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Shop Now
          </a>
        </div>
        <div className="relative flex justify-center md:justify-end">
          <div className="absolute inset-x-6 bottom-2 h-24 rounded-full bg-brand/10 blur-2xl" />
          <DeviceArt kind="phone" className="relative h-64 w-auto md:h-[340px]" />
        </div>
      </section>

      {/* Categories */}
      <section className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {categories.map((c) => (
          <button
            key={c.name}
            type="button"
            className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white py-6 shadow-sm transition hover:border-brand/40 hover:shadow-md"
          >
            <span className="grid h-14 w-14 place-items-center rounded-full bg-[#eef2f8] text-brand">
              {categoryIcon(c.kind)}
            </span>
            <span className="text-[15px] font-medium text-ink">{c.name}</span>
          </button>
        ))}
      </section>

      {/* Featured */}
      <section id="featured" className="mt-14 scroll-mt-24">
        <SectionHead title="Featured Products" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
          {featured.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      {/* Deals */}
      <section className="mt-14 overflow-hidden rounded-3xl bg-gradient-to-r from-brand via-[#2258ea] to-[#3f7bff] text-white">
        <div className="grid items-center gap-6 p-8 md:grid-cols-[1.4fr_1fr] md:p-10">
          <div>
            <h2 className="text-2xl font-semibold md:text-3xl">⚡ Deals of the Day</h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/85">
              Bundle the Galaxy S24 Ultra with Buds2 Pro and save up to ₹15,000 instantly.
            </p>
            <div className="mt-6 flex items-center gap-3">
              {[
                { v: pad(hours), l: "HRS" },
                { v: pad(minutes), l: "MIN" },
                { v: pad(seconds), l: "SEC" },
              ].map((b) => (
                <div key={b.l} className="w-14 rounded-lg bg-white/15 py-2 text-center backdrop-blur">
                  <div className="text-xl font-bold tabular-nums">{b.v}</div>
                  <div className="text-[10px] tracking-widest text-white/70">{b.l}</div>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="mt-7 inline-flex h-11 items-center rounded-lg bg-white px-7 text-sm font-semibold text-brand hover:bg-slate-100"
            >
              Claim Offer
            </button>
          </div>
          <div className="relative hidden justify-center md:flex">
            <div className="absolute inset-0 rounded-full bg-white/20 blur-3xl" />
            <DeviceArt kind="buds" className="relative h-56 w-auto translate-x-6 translate-y-4" />
          </div>
        </div>
      </section>

      {/* Best sellers */}
      <section className="mt-14">
        <SectionHead title="Best Sellers" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
          {bestSellers.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      {/* Recently viewed */}
      <section className="mt-14">
        <h2 className="mb-6 text-2xl font-semibold tracking-tight text-ink md:text-[28px]">
          Recently Viewed
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
          {recentlyViewed.map((p) => (
            <article key={p.id} className="rounded-2xl bg-[#f5f7fa] p-3">
              <DeviceArt kind={p.art} className="mx-auto h-24 w-full max-w-[120px]" />
              <h3 className="mt-3 truncate text-[13px] font-medium text-ink">{p.name}</h3>
              <p className="text-xs font-semibold text-slate-600">{rupees(p.price)}</p>
            </article>
          ))}
        </div>
      </section>

      <p className="mt-10 text-center text-xs text-slate-400">
        Demo catalogue — products and cart are outside Module 16 scope.{" "}
        <Link to="/signin" className="text-brand hover:underline">
          Sign in
        </Link>{" "}
        to manage your account.
      </p>
    </div>
  );
}
