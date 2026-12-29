import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { assetUrl } from "../api/axios";
import { getHome } from "../api/home";
import ProductCard from "../components/ProductCard";
import PageLoader from "../components/PageLoader";
import { useShop } from "../context/ShopContext";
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
  const common = { className: "h-6 w-6", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", "aria-hidden": "true" };
  if (kind === "tablet") return <svg viewBox="0 0 24 24" {...common}><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>;
  if (kind === "watch") return <svg viewBox="0 0 24 24" {...common}><rect x="7" y="6" width="10" height="12" rx="3" /><path d="M9 6V3h6v3M9 18v3h6v-3" /></svg>;
  if (kind === "buds") return <svg viewBox="0 0 24 24" {...common}><path d="M7 4.5a3 3 0 0 0-3 3v3a3 3 0 0 0 6 0v-3a3 3 0 0 0-3-3ZM17 4.5a3 3 0 0 1 3 3v3a3 3 0 0 1-6 0v-3a3 3 0 0 1 3-3Z" /><path d="M7 13.5v3a3 3 0 0 0 3 3M17 13.5v3a3 3 0 0 1-3 3" /></svg>;
  return <svg viewBox="0 0 24 24" {...common}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>;
};

const SectionHead = ({ title, to }) => (
  <div className="mb-6 flex items-end justify-between">
    <h2 className="text-2xl font-semibold tracking-tight text-ink md:text-[28px]">{title}</h2>
    {to && <Link to={to} className="text-sm font-medium text-brand hover:underline">View All →</Link>}
  </div>
);

const pad = (n) => String(n).padStart(2, "0");

// The live clock lives here, not in Home, so one tick per second repaints the
// countdown instead of the hero, categories and every product card.
function DealCountdown({ endMs, onEnd }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remaining = Math.max(0, Math.floor((endMs - now) / 1000));
  useEffect(() => {
    if (remaining === 0) onEnd?.();
  }, [remaining, onEnd]);
  const days = Math.floor(remaining / 86400);
  const hours = Math.floor((remaining % 86400) / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;

  return (
    <div role="timer" className="mt-6 flex items-center gap-3" aria-label={`Deal ends in ${days} days ${pad(hours)} hours ${pad(minutes)} minutes`}>
      {[
        ...(days > 0 ? [{ v: pad(days), l: "DAYS" }] : []),
        { v: pad(hours), l: "HRS" }, { v: pad(minutes), l: "MIN" }, { v: pad(seconds), l: "SEC" },
      ].map((b) => (
        <div key={b.l} className="w-14 rounded-lg bg-white/15 py-2 text-center backdrop-blur">
          <div className="text-xl font-bold tabular-nums">{b.v}</div>
          <div className="text-[10px] tracking-widest text-white/70">{b.l}</div>
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const [data, setData] = useState({ hero: null, featured: [], bestsellers: [], deal: null, categories: [] });
  const [recent, setRecent] = useState(readRecent);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [dealBusy, setDealBusy] = useState(false);
  const [dealEndMs, setDealEndMs] = useState(0);
  const [dealActive, setDealActive] = useState(false);
  const { addToCart } = useShop();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data: result } = await getHome();
        if (alive) {
          setLoadError("");
          setData(result);
          if (result.deal) {
            const end = result.deal.dealEndsAt
              ? new Date(result.deal.dealEndsAt).getTime()
              : (() => {
                  const midnight = new Date();
                  midnight.setHours(24, 0, 0, 0);
                  return midnight.getTime();
                })();
            setDealEndMs(end);
            setDealActive(end > Date.now());
          } else {
            setDealActive(false);
          }
        }
      } catch (err) {
        if (alive) {
          setLoadError(err.response?.data?.message || "Could not load the home page");
          setData({ hero: null, featured: [], bestsellers: [], deal: null, categories: [] });
          setDealActive(false);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [reload]);

  useEffect(() => {
    const sync = () => setRecent(readRecent());
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => { window.removeEventListener("storage", sync); window.removeEventListener("focus", sync); };
  }, []);

  const { hero, featured, bestsellers, deal, categories: rawCategories } = data;
  const heroImage = hero?.images?.[2] || hero?.images?.[0];

  const addDealToCart = async () => {
    if (!deal || dealBusy || deal.stock === 0) return;
    setDealBusy(true);
    try {
      await addToCart(deal, 1);
    } catch {
      /* shop state surfaces failures on the detail/cart pages */
    } finally {
      setDealBusy(false);
    }
  };
  const order = ["phones", "tablets", "watches", "earbuds"];
  const categories = rawCategories
    .filter((c) => c.slug !== "uncategorized")
    .sort((a, b) => (order.indexOf(a.slug) + 1 || 99) - (order.indexOf(b.slug) + 1 || 99));

  if (loading) return <PageLoader label="Loading home page" className="py-24" />;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-12 md:py-8">
      {loadError && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <span className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setReload((n) => n + 1);
              }}
              className="font-semibold underline"
            >
              Retry
            </button>
            <Link to="/products" className="font-semibold underline">
              Browse all products
            </Link>
          </span>
        </div>
      )}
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
              {hero.mrp > hero.price && <span className="text-lg text-slate-600 line-through">{rupees(hero.mrp)}</span>}
            </div>
          )}
          <Link to={hero ? `/products/${hero._id}` : "/products"} className="mt-7 inline-flex h-11 items-center rounded-lg bg-brand px-7 text-sm font-semibold text-white hover:bg-brand-dark">
            Shop Now
          </Link>
        </div>
        <div className="relative flex justify-center md:justify-end">
          <div className="absolute inset-x-6 bottom-2 h-24 rounded-full bg-brand/10 blur-2xl" />
          {heroImage ? (
            <img src={assetUrl(heroImage.url)} alt={hero.name} width={1000} height={800} loading="eager" fetchPriority="high" decoding="async" draggable={false} className="relative h-64 w-auto max-w-full rounded-3xl bg-white object-contain p-4 shadow-xl md:h-[340px]" />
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

      {featured.length > 0 && (
        <section id="featured" className="mt-14 scroll-mt-24">
          <SectionHead title="Featured Products" to="/products" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {featured.map((p) => <ProductCard key={p._id} product={p} />)}
          </div>
        </section>
      )}

      {dealActive && (
        <section className="mt-14 overflow-hidden rounded-3xl bg-gradient-to-r from-brand via-[#2258ea] to-[#3f7bff] text-white">
          <div className="grid items-center gap-6 p-8 md:grid-cols-[1.15fr_1fr] md:p-10">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/80">Deal of the Day</p>
              <h2 className="mt-2 text-2xl font-semibold md:text-3xl">{deal.name}</h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-white/85">
                {deal.description || "Today's featured Galaxy offer. Check the price before it ends."}
              </p>
              <div className="mt-4 flex flex-wrap items-baseline gap-3">
                <span className="text-2xl font-bold">{rupees(deal.price)}</span>
                {deal.mrp > deal.price && (
                  <>
                    <span className="text-white/70 line-through">{rupees(deal.mrp)}</span>
                    <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">Save {rupees(deal.mrp - deal.price)}</span>
                  </>
                )}
              </div>
              <DealCountdown endMs={dealEndMs} onEnd={() => setDealActive(false)} />
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to={`/products/${deal._id}`} className="inline-flex h-11 items-center rounded-lg bg-white px-7 text-sm font-semibold text-brand hover:bg-slate-100">Shop deal</Link>
                {deal.variantCount > 1 ? (
                  <Link to={`/products/${deal._id}`} className="inline-flex h-11 items-center rounded-lg border border-white/60 px-7 text-sm font-semibold text-white transition hover:bg-white/10">
                    Choose options
                  </Link>
                ) : (
                  <button type="button" onClick={addDealToCart} disabled={dealBusy || deal.stock === 0} className="inline-flex h-11 items-center rounded-lg border border-white/60 px-7 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-50">
                    {deal.stock === 0 ? "Out of stock" : dealBusy ? "Adding..." : "Add to cart"}
                  </button>
                )}
              </div>
            </div>
            <div className="hidden justify-center md:flex">
              {deal.images?.[0] && (
                <Link to={`/products/${deal._id}`} className="rounded-2xl bg-white p-3 shadow-xl transition hover:shadow-2xl">
                  <img src={assetUrl(deal.images[0].url)} alt={deal.name} width={1000} height={800} loading="lazy" className="h-56 w-auto object-contain" />
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {bestsellers.length > 0 && (
        <section className="mt-14">
          <SectionHead title="Best Sellers" to="/products" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {bestsellers.map((p) => <ProductCard key={p._id} product={p} />)}
          </div>
        </section>
      )}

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

    </div>
  );
}
