import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api, { assetUrl } from "../api/axios";
import useAuth from "../api/auth";
import { addToCart as addToCartApi } from "../api/cart";
import { addGuestItem } from "../utils/guestCart";
import useCountdown from "../hooks/useCountdown";
import { rupees } from "../utils/money";

const RECENT_KEY = "samverse_recently_viewed";

const readRecent = () => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").slice(0, 5);
  } catch {
    return [];
  }
};

const categoryKind = (slug) =>
  /phone/.test(slug) ? "phone" : /tab/.test(slug) ? "tablet" : /watch/.test(slug) ? "watch" : "buds";

const categoryIcon = (kind) => {
  const common = { className: "h-6 w-6", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round" };
  if (kind === "tablet") return <svg viewBox="0 0 24 24" {...common}><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>;
  if (kind === "watch") return <svg viewBox="0 0 24 24" {...common}><rect x="7" y="6" width="10" height="12" rx="3" /><path d="M9 6V3h6v3M9 18v3h6v-3" /></svg>;
  if (kind === "buds") return <svg viewBox="0 0 24 24" {...common}><path d="M7 4.5a3 3 0 0 0-3 3v3a3 3 0 0 0 6 0v-3a3 3 0 0 0-3-3ZM17 4.5a3 3 0 0 1 3 3v3a3 3 0 0 1-6 0v-3a3 3 0 0 1 3-3Z" /><path d="M7 13.5v3a3 3 0 0 0 3 3M17 13.5v3a3 3 0 0 1-3 3" /></svg>;
  return <svg viewBox="0 0 24 24" {...common}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>;
};

const CartIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="20.5" r="1.2" /><circle cx="19" cy="20.5" r="1.2" />
    <path d="M1.5 2.5h3l2.5 12.4a2 2 0 0 0 2 1.6h9a2 2 0 0 0 2-1.6L22 6H5.5" />
  </svg>
);

const SectionHead = ({ title, to }) => (
  <div className="mb-6 flex items-end justify-between">
    <h2 className="text-2xl font-semibold tracking-tight text-ink md:text-[28px]">{title}</h2>
    {to && <Link to={to} className="text-sm font-medium text-brand hover:underline">View All →</Link>}
  </div>
);

function ProductCard({ product, user }) {
  const add = async (event) => {
    event.preventDefault();
    if (product.stock === 0) return;
    if (user) {
      try { await addToCartApi(product._id, 1); } catch { return; }
    } else {
      await addGuestItem(product);
    }
  };
  return (
    <Link to={`/products/${product._id}`} className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative rounded-xl bg-white p-2">
        <img src={assetUrl(product.images[0]?.url)} alt={product.name} loading="lazy" className="mx-auto h-40 w-full object-contain" />
        {product.discountPercent > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-[#c1121f] px-2 py-0.5 text-[10px] font-bold text-white">{product.discountPercent}% off</span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-1 pt-4">
        <p className="text-xs text-slate-400">{product.categoryName}</p>
        <h3 className="mt-0.5 truncate text-[15px] font-semibold leading-snug text-ink">{product.name}</h3>
        {product.rating?.count > 0 && (
          <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
            <span className="text-amber-500">★</span>
            <span className="font-medium text-slate-700">{product.rating.average}</span>
            <span>({product.rating.count})</span>
          </div>
        )}
        <div className="mt-auto flex items-center justify-between pt-3">
          <span className="text-lg font-bold text-ink">{rupees(product.price)}</span>
          {product.mrp > product.price && <span className="text-xs text-slate-400 line-through">{rupees(product.mrp)}</span>}
          <button type="button" onClick={add} aria-label={`Add ${product.name} to cart`} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-brand hover:text-brand">
            <CartIcon />
          </button>
        </div>
      </div>
    </Link>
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
  const user = useAuth();
  const [data, setData] = useState({ hero: null, featured: [], bestsellers: [], categories: [] });
  const [recent, setRecent] = useState(readRecent);
  const [loading, setLoading] = useState(true);
  const [left] = useCountdown(secondsToMidnight());
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const seconds = left % 60;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data: result } = await api.get("/products/home");
        if (alive) setData(result);
      } catch {
        if (alive) setData({ hero: null, featured: [], bestsellers: [], categories: [] });
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const sync = () => setRecent(readRecent());
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => { window.removeEventListener("storage", sync); window.removeEventListener("focus", sync); };
  }, []);

  const { hero, featured, bestsellers, categories: rawCategories } = data;
  const order = ["phones", "tablets", "watches", "earbuds"];
  const categories = rawCategories
    .filter((c) => c.slug !== "uncategorized")
    .sort((a, b) => (order.indexOf(a.slug) + 1 || 99) - (order.indexOf(b.slug) + 1 || 99));

  if (loading) return <p className="py-24 text-center text-sm text-slate-500">Loading home page...</p>;

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 md:px-12 md:py-8">
      <section className="grid items-center gap-8 overflow-hidden rounded-3xl bg-[#eef2f8] p-6 md:grid-cols-2 md:p-10">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
            Featured deal
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-[1.1] tracking-tight text-ink md:text-6xl">
            {hero ? hero.name : "Discover Samsung"}
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-slate-600">
            {hero?.description || "Explore the latest Galaxy phones, tablets, watches and earbuds."}
          </p>
          {hero && (
            <div className="mt-6 flex items-baseline gap-3">
              <span className="text-3xl font-bold text-ink">{rupees(hero.price)}</span>
              {hero.mrp > hero.price && <span className="text-lg text-slate-400 line-through">{rupees(hero.mrp)}</span>}
            </div>
          )}
          <Link to={hero ? `/products/${hero._id}` : "/products"} className="mt-7 inline-flex h-11 items-center rounded-lg bg-brand px-7 text-sm font-semibold text-white hover:bg-brand-dark">
            Shop Now
          </Link>
        </div>
        <div className="relative flex justify-center md:justify-end">
          <div className="absolute inset-x-6 bottom-2 h-24 rounded-full bg-brand/10 blur-2xl" />
          {hero?.images?.[0] ? (
            <img src={assetUrl(hero.images[0].url)} alt={hero.name} className="relative h-64 w-auto max-w-full rounded-3xl bg-white object-contain p-4 shadow-xl md:h-[340px]" />
          ) : (
            <div className="relative h-64 w-64 rounded-3xl bg-white/60 md:h-[340px]" />
          )}
        </div>
      </section>

      <section className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {categories.map((c) => (
          <Link key={c._id} to={`/products?category=${c.slug}`} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm transition hover:border-brand/40 hover:shadow-md">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#eef2f8] text-brand">{categoryIcon(categoryKind(c.slug))}</span>
            <span className="text-[15px] font-semibold text-ink">{c.name}</span>
          </Link>
        ))}
      </section>

      <section id="featured" className="mt-14 scroll-mt-24">
        <SectionHead title="Featured Products" to="/products" />
        {featured.length ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {featured.map((p) => <ProductCard key={p._id} product={p} user={user} />)}
          </div>
        ) : <p className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">No products are featured yet.</p>}
      </section>

      <section className="mt-14 overflow-hidden rounded-3xl bg-gradient-to-r from-brand via-[#2258ea] to-[#3f7bff] text-white">
        <div className="grid items-center gap-6 p-8 md:grid-cols-[1.4fr_1fr] md:p-10">
          <div>
            <h2 className="text-2xl font-semibold md:text-3xl">⚡ Deals of the Day</h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/85">
              Fresh offers on Galaxy devices. Check today's price before it ends.
            </p>
            <div className="mt-6 flex items-center gap-3">
              {[
                { v: pad(hours), l: "HRS" }, { v: pad(minutes), l: "MIN" }, { v: pad(seconds), l: "SEC" },
              ].map((b) => (
                <div key={b.l} className="w-14 rounded-lg bg-white/15 py-2 text-center backdrop-blur">
                  <div className="text-xl font-bold tabular-nums">{b.v}</div>
                  <div className="text-[10px] tracking-widest text-white/70">{b.l}</div>
                </div>
              ))}
            </div>
            <Link to="/products" className="mt-7 inline-flex h-11 items-center rounded-lg bg-white px-7 text-sm font-semibold text-brand hover:bg-slate-100">See all deals</Link>
          </div>
          <div className="hidden justify-center md:flex">
            {bestsellers[0]?.images?.[0] && (
              <div className="rounded-2xl bg-white p-3 shadow-xl">
                <img src={assetUrl(bestsellers[0].images[0].url)} alt={bestsellers[0].name} loading="lazy" className="h-56 w-auto object-contain" />
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mt-14">
        <SectionHead title="Best Sellers" to="/products" />
        {bestsellers.length ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {bestsellers.map((p) => <ProductCard key={p._id} product={p} user={user} />)}
          </div>
        ) : <p className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">No best sellers are set yet.</p>}
      </section>

      {recent.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-6 text-2xl font-semibold tracking-tight text-ink md:text-[28px]">Recently Viewed</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {recent.map((p) => (
              <Link key={p._id} to={`/products/${p._id}`} className="rounded-2xl bg-white p-3 transition hover:shadow-sm">
                <img src={assetUrl(p.image)} alt={p.name} loading="lazy" className="mx-auto h-24 w-full object-contain" />
                <h3 className="mt-3 truncate text-[13px] font-medium text-ink">{p.name}</h3>
                <p className="text-xs font-semibold text-slate-600">{rupees(p.price)}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <p className="mt-10 text-center text-xs text-slate-400">
        Home page sections are curated in the admin product editor.{" "}
        <Link to="/signin" className="text-brand hover:underline">Sign in</Link> to manage your account.
      </p>
    </div>
  );
}
