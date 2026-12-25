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

export default function Wishlist() {
  const user = useAuth();
  const { addToCart, refreshWishlist } = useShop();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      try {
        const data = await getWishlist();
        if (alive) setItems(data.items);
      } catch {
        if (alive) setNotice({ text: "Could not load your wishlist", error: true });
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user]);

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
    <div className="mx-auto w-full max-w-[1440px] px-4 py-8 md:px-8 xl:px-10">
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
          role="status"
          aria-live="polite"
          className={`mt-4 rounded-lg px-4 py-2.5 text-sm ${notice.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}
        >
          {notice.text}
        </p>
      )}

      {loading ? (
        <PageLoader label="Loading wishlist" />
      ) : items.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className="mx-auto h-14 w-14 text-slate-300" aria-hidden="true">
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21.2l7.8-7.7 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
          </svg>
          <p className="mt-4 text-base font-semibold text-ink">Nothing saved yet</p>
          <p className="mt-1 text-sm text-slate-500">Tap the heart on any product to keep it here.</p>
          <Link to="/products" className="mt-5 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">Browse products</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const off = discountPercent(item);
            const stock = stockLine(item);
            const busy = busyId === item.productId;
            return (
              <article key={item.productId} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition hover:border-slate-300 hover:shadow-sm">
                <Link to={`/products/${item.productId}`} className="block bg-white p-5">
                  {item.image ? (
                    <img src={assetUrl(item.image)} alt={item.name} loading="lazy" className="mx-auto h-40 w-full object-contain transition duration-300 group-hover:scale-[1.03]" />
                  ) : (
                    <div className="grid h-40 place-items-center text-xs text-slate-400">No image</div>
                  )}
                </Link>
                <div className="flex flex-1 flex-col border-t border-slate-100 p-4">
                  <Link to={`/products/${item.productId}`} className="line-clamp-2 text-sm font-semibold text-ink hover:text-brand">
                    {item.name}
                  </Link>
                  <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-lg font-bold text-ink">{rupees(item.price)}</span>
                    {off > 0 && (
                      <>
                        <span className="text-xs text-slate-400 line-through">{rupees(item.mrp)}</span>
                        <span className="text-xs font-semibold text-emerald-600">{off}% off</span>
                      </>
                    )}
                  </div>
                  <p className={`mt-1 text-xs font-medium ${stock.tone}`}>{stock.text}</p>
                  <div className="mt-auto flex gap-2 pt-4">
                    {item.variantCount > 1 ? (
                      <Link
                        to={`/products/${item.productId}`}
                        className="flex h-9 flex-1 items-center justify-center rounded-lg bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-dark"
                      >
                        Choose options
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => moveToCart(item)}
                        disabled={busy || item.stock <= 0}
                        className="h-9 flex-1 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? "Moving..." : item.stock <= 0 ? "Out of stock" : "Move to cart"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => drop(item)}
                      disabled={busy}
                      aria-label={`Remove ${item.name} from wishlist`}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Remove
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
