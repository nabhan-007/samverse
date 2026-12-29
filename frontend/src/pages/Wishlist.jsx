import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import useAuth from "../api/auth";
import { assetUrl } from "../api/axios";
import { getWishlist, removeFromWishlist } from "../api/cart";
import { useShop } from "../context/ShopContext";
import { rupees } from "../utils/money";
import PageLoader from "../components/PageLoader";

const discountPercent = (item) =>
  item.mrp > item.price ? Math.round((1 - item.price / item.mrp) * 100) : 0;

const stockLine = (item) => {
  if (item.stock <= 0) return { text: "Out of stock", tone: "text-red-600" };
  if (item.stock <= 5) return { text: `Only ${item.stock} left`, tone: "text-amber-600" };
  return { text: "In stock", tone: "text-emerald-600" };
};

const TrashIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7M10 11v6M14 11v6" />
  </svg>
);

export default function Wishlist() {
  const user = useAuth();
  const { addToCart, refreshWishlist } = useShop();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      try {
        const data = await getWishlist();
        if (alive) {
          setLoadError("");
          setItems(data.items);
        }
      } catch (err) {
        if (alive)
          setLoadError(err.response?.data?.message || "Could not load your wishlist");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user, reload]);

  if (!user) return <Navigate to="/signin" replace />;

  const moveToCart = async (item) => {
    setNotice(null);
    setBusyId(item.productId);
    try {
      await addToCart({ _id: item.productId }, 1);
    } catch (err) {
      setNotice({ text: err.response?.data?.message || "Could not add to cart", error: true });
      setBusyId("");
      return;
    }
    try {
      await removeFromWishlist(item.productId);
      await refreshWishlist();
      setItems((list) => list.filter((row) => row.productId !== item.productId));
      setNotice({ text: `${item.name} moved to your cart`, error: false });
    } catch {
      setNotice({ text: "Added to cart, but could not remove it from your wishlist", error: true });
    } finally {
      setBusyId("");
    }
  };

  const drop = async (item) => {
    setNotice(null);
    setBusyId(item.productId);
    try {
      await removeFromWishlist(item.productId);
      setItems((list) => list.filter((row) => row.productId !== item.productId));
      await refreshWishlist();
      setNotice({ text: `${item.name} removed from your wishlist`, error: false });
    } catch {
      setNotice({ text: "Could not remove that item", error: true });
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-8 xl:px-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink md:text-3xl">Your wishlist</h1>
          <p className="mt-1 text-sm text-slate-500">
            {items.length ? `${items.length} saved ${items.length === 1 ? "item" : "items"}` : "Keep the products you are considering in one place."}
          </p>
        </div>
        <Link to="/products" className="text-sm font-semibold text-brand hover:text-brand-dark">Continue shopping</Link>
      </div>

      {notice && (
        <p
          role={notice.error ? "alert" : "status"}
          aria-live="polite"
          className={`mt-4 rounded-lg px-4 py-2.5 text-sm ${notice.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}
        >
          {notice.text}
        </p>
      )}

      {loading ? (
        <PageLoader label="Loading wishlist" />
      ) : loadError ? (
        <div role="alert" className="mt-6 rounded-2xl border border-red-200 bg-white px-6 py-16 text-center">
          <p className="text-sm text-red-600">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setReload((n) => n + 1);
            }}
            className="mt-4 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className="mx-auto h-14 w-14 text-slate-300" aria-hidden="true">
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21.2l7.8-7.7 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
          </svg>
          <p className="mt-4 text-base font-semibold text-ink">Nothing saved yet</p>
          <p className="mt-1 text-sm text-slate-500">Tap the heart on any product to keep it here.</p>
          <Link to="/products" className="mt-5 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">Browse products</Link>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => {
            const off = discountPercent(item);
            const stock = stockLine(item);
            const busy = busyId === item.productId;
            return (
              <article key={item.productId} className="group flex flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white transition hover:border-slate-300 hover:shadow-sm">
                <Link to={`/products/${item.productId}`} className="relative block bg-white px-3 pb-2 pt-3">
                  {off > 0 && (
                    <span className="absolute left-2.5 top-2.5 z-10 rounded-full bg-[#c1121f] px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                      {off}% off
                    </span>
                  )}
                  {item.image ? (
                    <img src={assetUrl(item.image)} alt={item.name} loading="lazy" className="mx-auto h-28 w-full object-contain transition duration-300 group-hover:scale-[1.03] sm:h-32 xl:h-36" />
                  ) : (
                    <div className="grid h-28 place-items-center text-[11px] text-slate-400 sm:h-32 xl:h-36">No image</div>
                  )}
                </Link>
                <div className="flex flex-1 flex-col border-t border-slate-100 p-3">
                  <Link to={`/products/${item.productId}`} className="line-clamp-2 text-xs font-semibold leading-snug text-ink hover:text-brand sm:text-sm">
                    {item.name}
                  </Link>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className="text-sm font-bold text-ink sm:text-base">{rupees(item.price)}</span>
                    {off > 0 && (
                      <span className="text-[11px] text-slate-500 line-through">{rupees(item.mrp)}</span>
                    )}
                  </div>
                  <p className={`mt-1 text-[11px] font-medium ${stock.tone}`}>{stock.text}</p>
                  <div className="mt-auto flex gap-1.5 pt-3">
                    {item.variantCount > 1 ? (
                      <Link
                        to={`/products/${item.productId}`}
                        className="flex h-9 min-w-0 flex-1 items-center justify-center rounded-lg bg-brand px-2 text-[11px] font-semibold text-white transition hover:bg-brand-dark sm:text-xs"
                      >
                        Choose options
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => moveToCart(item)}
                        disabled={busy || item.stock <= 0}
                        className="h-9 min-w-0 flex-1 rounded-lg bg-brand px-2 text-[11px] font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50 sm:text-xs"
                      >
                        {busy ? "Moving..." : item.stock <= 0 ? "Out of stock" : "Move to cart"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => drop(item)}
                      disabled={busy}
                      aria-label={`Remove ${item.name} from wishlist`}
                      title="Remove from wishlist"
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
