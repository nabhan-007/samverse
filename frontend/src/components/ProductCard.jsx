import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { assetUrl } from "../api/axios";
import { useShop } from "../context/ShopContext";
import { rupees } from "../utils/money";
import { colourSwatch, variantColours } from "../utils/variant";

export default function ProductCard({ product }) {
  const navigate = useNavigate();
  const { user, cartItems, wishlistIds, addToCart, changeQuantity, toggleWishlist } = useShop();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const colourNames = variantColours(product.variants || []);
  const colourDots = colourNames
    .map((name) => ({
      name,
      hex:
        (product.variants || [])
          .filter((variant) => (variant.attributes?.colour || "") === name)
          .map(colourSwatch)
          .find(Boolean) || "",
    }))
    .filter((entry) => entry.hex);
  const visibleDots = colourDots.slice(0, 5);
  const extraColours = colourDots.length - visibleDots.length;
  const defaultVariant = product.defaultVariantId ? String(product.defaultVariantId) : "";
  const qty = cartItems.reduce((sum, item) => {
    if (String(item.productId) !== String(product._id)) return sum;
    return (item.variantId || defaultVariant) === defaultVariant ? sum + item.quantity : sum;
  }, 0);
  const saved = wishlistIds.includes(String(product._id));
  const soldOut = product.stock === 0;
  const maxQty = Math.min(product.stock ?? 10, 10);
  const atMax = qty >= maxQty;

  const run = async (event, action) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not update your cart");
    } finally {
      setBusy(false);
    }
  };

  const onWish = (event) =>
    run(event, async () => {
      if (!user) {
        navigate(`/signin?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      await toggleWishlist(product._id);
    });

  return (
    <div className="press group flex flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]">
      <div className="relative rounded-xl bg-white p-2">
        <Link to={`/products/${product._id}`} className="block">
          <img src={assetUrl(product.images?.[0]?.url)} alt={product.name} loading="lazy" className="mx-auto aspect-square w-full object-contain" />
        </Link>
        <div className="absolute left-2 top-2 flex max-w-[calc(100%-4rem)] flex-col items-start gap-1.5">
          {product.homePlacement === "deal" && (
            <span className="max-w-full truncate rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">Deal of the Day</span>
          )}
          {product.homePlacement === "bestseller" && (
            <span className="max-w-full truncate rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-ink shadow-sm">Bestseller</span>
          )}
          {product.homePlacement === "featured" && (
            <span className="max-w-full truncate rounded-full bg-brand px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">Featured</span>
          )}
          {product.discountPercent > 0 && (
            <span className="max-w-full truncate rounded-full bg-[#c1121f] px-2.5 py-1 text-xs font-bold text-white shadow-sm">{product.discountPercent}% off</span>
          )}
        </div>
        <button
          type="button"
          onClick={onWish}
          disabled={busy}
          aria-label={saved ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          aria-pressed={saved}
          className={`absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-white/90 shadow-sm transition ${saved ? "text-rose-600" : "text-slate-400 hover:text-brand"}`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8">
            <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
          </svg>
        </button>
      </div>
      <div className="flex flex-1 flex-col px-1 pt-3">
        <Link to={`/products/${product._id}`} className="block">
        <p className="truncate text-xs text-slate-500">{product.categoryName}</p>
        <h3 className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">{product.name}</h3>
        {product.rating?.count > 0 && (
          <p className="mt-1 text-xs text-slate-500">★ {product.rating.average} ({product.rating.count})</p>
        )}
        {colourDots.length > 0 && (
          <div
            className="mt-1.5 flex flex-wrap items-center gap-1.5"
            role="img"
            aria-label={`Available in ${colourNames.length} ${colourNames.length === 1 ? "colour" : "colours"}: ${colourNames.join(", ")}`}
          >
            {visibleDots.map((entry) => (
              <span
                key={entry.name}
                aria-hidden="true"
                className="h-3 w-3 rounded-full border border-slate-300"
                style={{ backgroundColor: entry.hex }}
              />
            ))}
            {extraColours > 0 && (
              <span aria-hidden="true" className="text-[10px] font-semibold text-slate-500">
                +{extraColours}
              </span>
            )}
          </div>
        )}
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-sm">
          {product.priceFrom && <span className="text-xs font-medium text-slate-500">From</span>}
          <span className="font-bold text-brand">{rupees(product.price)}</span>
          {product.mrp > product.price && <span className="text-xs text-slate-500 line-through">{rupees(product.mrp)}</span>}
        </p>
        {product.saleEndsAt && (
          <p className="mt-0.5 text-[11px] font-medium text-rose-600">
            Offer ends {new Date(product.saleEndsAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
          </p>
        )}
        {product.codEligible && <p className="mt-1 text-[10px] font-medium text-emerald-700">Cash on delivery</p>}
        </Link>
        <div className="mt-auto pt-3">
          {product.variantCount > 1 ? (
            <Link
              to={`/products/${product._id}`}
              className="flex h-11 w-full items-center justify-center rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark"
            >
              Choose options
            </Link>
          ) : soldOut ? (
            <button type="button" disabled className="h-11 w-full cursor-not-allowed rounded-lg bg-slate-200 text-sm font-semibold text-slate-500">
              Out of stock
            </button>
          ) : qty > 0 ? (
            <div className="flex h-11 w-full items-center justify-between overflow-hidden rounded-xl border border-brand/30 bg-brand/5">
              <button
                type="button"
                disabled={busy}
                onClick={(e) => run(e, () => changeQuantity(product._id, qty - 1, product.defaultVariantId))}
                aria-label={qty === 1 ? `Remove ${product.name} from cart` : `Decrease quantity of ${product.name}`}
                className="grid h-full w-11 shrink-0 place-items-center text-brand transition hover:bg-brand/10 active:bg-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M5 12h14" />
                </svg>
              </button>
              <span className="flex items-baseline gap-1 text-sm tabular-nums" aria-live="polite">
                <span className="font-bold text-ink">{qty}</span>
                <span className="text-xs font-medium text-slate-500">in cart</span>
              </span>
              <button
                type="button"
                disabled={busy || atMax}
                onClick={(e) => run(e, () => changeQuantity(product._id, qty + 1, product.defaultVariantId))}
                aria-label={`Increase quantity of ${product.name}`}
                title={atMax ? "Max stock reached" : undefined}
                className="grid h-full w-11 shrink-0 place-items-center text-brand transition hover:bg-brand/10 active:bg-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={(e) => run(e, () => addToCart(product, 1, product.defaultVariantId))} className="h-11 w-full rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50">
              Add to cart
            </button>
          )}
          {notice && <p role="status" className="mt-1.5 text-xs font-medium text-red-600">{notice}</p>}
        </div>
      </div>
    </div>
  );
}
