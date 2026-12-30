import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import useAuth from "../api/auth";
import api, { assetUrl } from "../api/axios";
import { getCart, removeFromCart, setQuantity, quoteCoupons, listApplicableCoupons } from "../api/cart";
import { getGuestCart, setGuestQuantity, removeGuestItem } from "../utils/guestCart";
import { useShop } from "../context/ShopContext";
import { toast } from "../utils/toast";
import useDialog from "../utils/useDialog";
import PageLoader from "../components/PageLoader";
import { rupees } from "../utils/money";

// Mirrors the backend cart cap; the server still rejects anything over stock or this limit.
const MAX_QTY = 10;

export default function Cart() {
  const user = useAuth();
  const location = useLocation();
  const navNotice = location.state?.notice || "";
  const [items, setItems] = useState([]);
  const [guest, setGuest] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState([]);
  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [guestFailed, setGuestFailed] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCoupons, setShowCoupons] = useState(false);
  const [couponData, setCouponData] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const { refreshCart, wishlistIds, toggleWishlist } = useShop();
  const [savingLine, setSavingLine] = useState("");
  // Quote responses can land out of order; only the latest may set the total.
  const quoteSeq = useRef(0);
  // Cart writes replace the whole cart, so every line mutation shares one queue
  // and reads the latest items from refs instead of stale render state.
  const itemsRef = useRef([]);
  const guestRef = useRef([]);
  const cartQueue = useRef(Promise.resolve());
  const mounted = useRef(true);
  const applyItems = (next) => {
    if (!mounted.current) return;
    itemsRef.current = next;
    setItems(next);
  };
  const enqueue = (task) => {
    const nextTask = cartQueue.current.then(task, task);
    cartQueue.current = nextTask.catch(() => {});
    return nextTask;
  };
  const couponRef = useDialog(() => setShowCoupons(false), showCoupons);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (isAlive) => {
    if (!mounted.current) return;
    const alive = () => mounted.current && (!isAlive || isAlive());
    setLoading(true);
    setError("");
    setGuestFailed(0);
    try {
      if (user) {
        const [cart, addr] = await Promise.all([
          getCart(),
          api.get("/user/addresses").then((r) => r.data.data),
        ]);
        if (!alive()) return;
        applyItems(cart.items);
        setAddresses(addr.addresses || addr || []);
        const def = (addr.addresses || addr || []).find((a) => a.isDefault);
        setAddressId((current) => current || def?._id || (addr.addresses || addr || [])[0]?._id || "");
      } else {
        const stored = await getGuestCart();
        const details = await Promise.all(
          stored.map(async (item) => {
            try {
              const { data } = await api.get(`/products/${item.product}`);
              const product = data.product;
              const variant =
                (product.variants || []).find((v) => String(v._id) === String(item.variantId)) || null;
              return {
                ...product,
                price: variant?.price ?? product.price,
                mrp: variant?.mrp ?? product.mrp,
                stock: variant?.stock ?? product.stock,
                images: variant?.images?.length ? variant.images : product.images,
                variantId: item.variantId || null,
                variantLabel: variant?.label || "",
                quantity: item.quantity,
                available: (variant?.stock ?? product.stock) > 0 && (!variant || variant.status === "active"),
              };
            } catch {
              return null;
            }
          }),
        );
        const loaded = details.filter(Boolean);
        if (alive()) {
          guestRef.current = loaded;
          setGuest(loaded);
          setGuestFailed(details.length - loaded.length);
        }
      }
    } catch (err) {
      if (alive()) setError(err.response?.data?.message || "Could not load your cart");
    } finally {
      if (alive()) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let alive = true;
    queueMicrotask(() => {
      if (alive) load(() => alive);
    });
    return () => {
      alive = false;
    };
  }, [load]);

  const changeQty = (id, delta, variantId) =>
    enqueue(async () => {
      const list = user ? itemsRef.current : guestRef.current;
      const item = list.find(
        (x) =>
          String(x.productId || x._id) === String(id) &&
          String(x.variantId || "") === String(variantId || ""),
      );
      if (!item) return;
      if (mounted.current) setNotice("");
      try {
        if (user) {
          const next = item.quantity + delta;
          const data =
            next <= 0
              ? await removeFromCart(id, variantId)
              : await setQuantity(id, next, variantId);
          applyItems(data.items);
        } else {
          const next = item.quantity + delta;
          if (next <= 0) await removeGuestItem(id, variantId);
          else await setGuestQuantity(id, next, variantId);
          await load();
        }
      } catch (err) {
        if (mounted.current)
          setNotice(err.response?.data?.message || "Could not update quantity");
        return;
      }
      if (!mounted.current) return;
      setQuote(null);
      try {
        await refreshCart();
      } catch {
        /* badge refresh is best-effort; the cart update already succeeded */
      }
    });

  const drop = (id, variantId) =>
    enqueue(async () => {
      if (mounted.current) setNotice("");
      try {
        if (user) {
          const data = await removeFromCart(id, variantId);
          applyItems(data.items);
        } else {
          await removeGuestItem(id, variantId);
          await load();
        }
      } catch (err) {
        if (mounted.current)
          setNotice(err.response?.data?.message || "Could not remove item");
        return;
      }
      if (!mounted.current) return;
      setQuote(null);
      try {
        await refreshCart();
      } catch {
        /* badge refresh is best-effort; the removal already succeeded */
      }
    });

  const saveForLater = (item) =>
    enqueue(async () => {
      if (!mounted.current) return;
      const id = item.productId || item._id;
      const lineKey = `${id}-${item.variantId || ""}`;
      setNotice("");
      setSavingLine(lineKey);
      try {
        const saved = (wishlistIds || []).some((value) => String(value) === String(id));
        if (!saved) await toggleWishlist(id);
        const data = await removeFromCart(id, item.variantId);
        applyItems(data.items);
        if (mounted.current) setQuote(null);
        try {
          await refreshCart();
        } catch {
          /* badge refresh is best-effort; the removal already succeeded */
        }
        if (mounted.current) toast(`${item.name} saved to your wishlist`);
      } catch (err) {
        if (mounted.current)
          setNotice(err.response?.data?.message || "Could not save that item for later");
      } finally {
        if (mounted.current) setSavingLine("");
      }
    });

  const applyCodes = async (next) => {
    setBusy(true);
    setNotice("");
    const seq = ++quoteSeq.current;
    try {
      const result = await quoteCoupons(next, addressId);
      // A code the server refuses is dropped and reported once, so it can never
      // sit in the summary as a red row the shopper cannot act on.
      const rejected = result.rejected || [];
      const kept = next.filter((c) => !rejected.some((r) => r.code === c));
      if (rejected.length) toast(`${rejected[0].code}: ${rejected[0].reason}`);
      if (seq === quoteSeq.current) {
        setCodes(kept);
        setQuote(rejected.length ? { ...result, codes: kept } : result);
      }
      return kept;
    } catch (err) {
      if (seq === quoteSeq.current)
        toast(err.response?.data?.message || "Could not apply that code");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const applyCoupon = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    if (await applyCodes([code.trim().toUpperCase()])) setCode("");
  };

  const openCoupons = async () => {
    setShowCoupons(true);
    setCouponError("");
    if (!addressId) {
      setCouponError("Choose a delivery address first so we can check which coupons apply.");
      return;
    }
    setCouponLoading(true);
    try {
      setCouponData(await listApplicableCoupons(addressId, codes));
    } catch (err) {
      setCouponError(err.response?.data?.message || "Could not load coupons");
    } finally {
      setCouponLoading(false);
    }
  };

  const toggleCoupon = async (value) => {
    const next = codes.includes(value) ? [] : [value];
    const kept = await applyCodes(next);
    // Re-read the panel so the applied/available labels stay accurate.
    if (showCoupons && kept) {
      try {
        setCouponData(await listApplicableCoupons(addressId, kept));
      } catch {
        /* keep the last list rather than blanking the panel */
      }
    }
  };

  const removeCoupon = async (value) => {
    const next = codes.filter((c) => c !== value);
    if (next.length === 0) {
      setCodes(next);
      quoteSeq.current += 1;
      return setQuote(null);
    }
    await applyCodes(next);
  };

  const shown = user ? items : guest;
  const subtotal = quote ? quote.subtotal : (user ? items.filter((i) => i.available).reduce((s, i) => s + i.lineTotal, 0) : guest.filter((p) => p.available !== false).reduce((s, p) => s + p.price * p.quantity, 0));
  const discount = quote?.totalDiscount || 0;
  const total = quote ? quote.total : subtotal;
  const blocked = shown.some((item) => item.available === false);
  const checkoutParams = new URLSearchParams();
  if (codes.length) checkoutParams.set("codes", codes.join(","));
  if (addressId) checkoutParams.set("address", addressId);
  const checkoutQuery = checkoutParams.toString();

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-8 md:px-8 xl:px-10">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Your cart</h1>
      <p className="mt-1 text-sm text-slate-500">{user ? "Saved to your account" : "Guest cart. Sign in to check out."}</p>
      <p className="mt-2 text-sm"><Link to="/coupons" className="font-semibold text-brand hover:underline">See live coupons →</Link></p>

      {!user && (
        <p className="mt-4 rounded-lg bg-blue-50 px-4 py-3 text-sm text-blue-700">
          <Link to="/signin?next=/cart" className="font-semibold underline">Sign in</Link> to merge these items into your account.
        </p>
      )}
      {error && shown.length > 0 && (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
          <span>{error}</span>
          <button type="button" onClick={() => load()} className="font-semibold underline">Retry</button>
        </div>
      )}
      {guestFailed > 0 && (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <span>Could not load {guestFailed} {guestFailed === 1 ? "cart item" : "cart items"}.</span>
          <button type="button" onClick={() => load()} className="font-semibold underline">Retry</button>
        </div>
      )}
      {notice && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{notice}</p>}
      {navNotice && !error && !notice && <p role="status" className="mt-4 rounded-lg bg-blue-50 px-4 py-2.5 text-sm text-blue-700">{navNotice}</p>}

      {loading ? (
        <PageLoader label="Loading cart" />
      ) : error && shown.length === 0 ? (
        <div role="alert" className="mt-8 rounded-2xl border border-red-200 bg-white py-20 text-center">
          <p className="text-sm text-red-600">{error}</p>
          <button
            type="button"
            onClick={() => load()}
            className="mt-4 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white"
          >
            Retry
          </button>
        </div>
      ) : shown.length === 0 && guestFailed > 0 ? null : shown.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white py-20 text-center">
          <p className="text-sm text-slate-500">Your cart is empty</p>
          <Link to="/products" className="mt-4 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white">Browse products</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-3">
            {shown.map((item) => {
              const lineKey = `${item.productId || item._id}-${item.variantId || ""}`;
              const cap = Math.min(item.stock ?? MAX_QTY, MAX_QTY);
              const atCap = item.available === false || item.quantity >= cap;
              const capNote =
                atCap && item.available !== false
                  ? item.stock <= MAX_QTY
                    ? `Only ${item.stock} left`
                    : `Max ${MAX_QTY} per item`
                  : "";
              return (
              <div key={lineKey} className="flex flex-wrap gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 lg:flex-nowrap">
                <img src={assetUrl(item.image || item.images?.[0]?.url)} alt={item.name} loading="lazy" decoding="async" className="h-24 w-24 shrink-0 rounded-xl border border-slate-100 bg-white object-contain p-1" />
                <div className="min-w-0 flex-1">
                  <Link to={`/products/${item.productId || item._id}`} className="line-clamp-2 text-sm font-semibold text-ink hover:text-brand">{item.name}</Link>
                  {item.variantLabel && <p className="mt-0.5 text-xs text-slate-500">{item.variantLabel}</p>}
                  <p className="mt-0.5 text-sm font-bold text-brand tabular-nums">{rupees(item.price)}</p>
                  {item.available === false && <p className="mt-1 text-xs font-semibold text-red-600">Unavailable. Cannot be purchased.</p>}
                </div>
                <div className="flex w-full shrink-0 flex-col items-end justify-between gap-2 lg:w-auto">
                  <div className="flex items-center gap-2">
                    <button onClick={() => changeQty(item.productId || item._id, -1, item.variantId)} aria-label="Decrease quantity" className="grid h-11 w-11 place-items-center rounded-lg border border-slate-200 text-xl font-bold">−</button>
                    <span className="w-8 text-center text-base font-semibold tabular-nums">{item.quantity}</span>
                    <button
                      onClick={() => changeQty(item.productId || item._id, 1, item.variantId)}
                      disabled={atCap}
                      title={atCap ? (item.available === false ? "Currently unavailable" : "Maximum quantity reached") : undefined}
                      aria-label="Increase quantity"
                      className="grid h-11 w-11 place-items-center rounded-lg border border-slate-200 text-xl font-bold disabled:cursor-not-allowed disabled:opacity-40"
                    >+</button>
                  </div>
                  {capNote && <p className="text-xs text-slate-500">{capNote}</p>}
                  <div className="flex items-center gap-3">
                    {user ? (
                      <button
                        type="button"
                        onClick={() => saveForLater(item)}
                        disabled={savingLine === lineKey}
                        aria-busy={savingLine === lineKey}
                        className="py-1 text-sm font-semibold text-brand hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {savingLine === lineKey ? "Saving…" : "Save for later"}
                      </button>
                    ) : (
                      <Link to="/signin?next=/cart" className="py-1 text-sm font-semibold text-brand hover:underline">
                        Save for later
                      </Link>
                    )}
                    <button onClick={() => drop(item.productId || item._id, item.variantId)} className="py-1 text-sm font-semibold text-red-600">Remove</button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>

          <aside className="h-fit min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5">
            <h2 className="text-sm font-bold text-ink">Order summary</h2>

            {user && (
              <>
                <label className="mt-4 block text-xs font-medium text-slate-500">Deliver to
                  <select
                    value={addressId}
                    onChange={(e) => {
                      setAddressId(e.target.value);
                      // A quote is address-specific: drop it and the applied codes.
                      quoteSeq.current += 1;
                      setCodes([]);
                      setCode("");
                      setQuote(null);
                      setCouponData(null);
                    }}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand"
                  >
                    <option value="">Choose an address</option>
                    {addresses.map((a) => <option key={a._id} value={a._id}>{a.name}, {a.city}, {a.state || a.pin}</option>)}
                  </select>
                </label>

                <form onSubmit={applyCoupon} className="mt-4">
                  <label htmlFor="cart-coupon" className="text-xs font-medium text-slate-500">Coupon code</label>
                  <div className="mt-1 flex gap-2">
                    <input id="cart-coupon" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" placeholder="e.g. EID50" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm uppercase outline-none focus:border-brand" />
                    <button type="submit" disabled={busy || !code.trim()} className="h-10 rounded-lg border border-brand px-3 text-xs font-semibold text-brand disabled:opacity-40">Apply</button>
                  </div>
                </form>
                <button type="button" onClick={openCoupons} className="mt-2 text-xs font-semibold text-brand hover:underline">View applicable coupons</button>

                {quote && (
                  <div className="mt-3 space-y-1">
                    {quote.discounts.map((d) => (
                      <div key={d.code} className="flex items-center justify-between text-xs text-emerald-700">
                        <span>{d.code} <button type="button" onClick={() => removeCoupon(d.code)} aria-label={`Remove coupon ${d.code}`} className="px-1 text-slate-400">✕</button></span>
                        <span>−{rupees(d.discount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            <div className="mt-4 space-y-2 text-sm text-slate-600 tabular-nums">
              <div className="flex justify-between"><span>Subtotal</span><span>{rupees(subtotal)}</span></div>
              {discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>−{rupees(discount)}</span></div>}
              <div className="flex justify-between"><span>Delivery</span><span className="text-emerald-700">Free</span></div>
            </div>
            <div className="mt-4 flex justify-between border-t border-slate-100 pt-4 text-base font-bold text-ink tabular-nums">
              <span>Total</span><span>{rupees(total)}</span>
            </div>
            {user ? (
              blocked ? (
                <button disabled className="mt-5 h-11 w-full rounded-lg bg-slate-300 text-sm font-semibold text-white">
                  Some items are unavailable
                </button>
              ) : (
                <Link to={`/checkout${checkoutQuery ? `?${checkoutQuery}` : ""}`} className="mt-5 flex h-11 w-full items-center justify-center rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark">
                  Proceed to checkout
                </Link>
              )
            ) : (
              <Link to="/signin?next=/checkout" className="mt-5 flex h-11 w-full items-center justify-center rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark">
                Sign in to checkout
              </Link>
            )}
            <p className="mt-2 text-center text-xs text-slate-600">Cash on delivery available at checkout.</p>
          </aside>
        </div>
      )}

      {showCoupons && (
        <div className="overlay-in fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
          <div ref={couponRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Applicable coupons" className="panel-in mx-auto w-full max-w-[640px] rounded-2xl bg-white p-6 shadow-xl outline-none">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-ink">Coupons for this cart</h2>
                <p className="mt-1 text-sm text-slate-500">Only coupons that fit this cart are listed. One coupon per order — applying a new code replaces the current one.</p>
              </div>
              <button type="button" onClick={() => setShowCoupons(false)} aria-label="Close coupons" className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:text-ink">✕</button>
            </div>

            {couponError && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{couponError}</p>}

            {couponLoading ? (
              <PageLoader label="Loading coupons" className="py-6" size="h-10 w-10" />
            ) : couponData && (
              <>
                <h3 className="mt-6 text-xs font-bold uppercase tracking-wide text-emerald-700">Can apply now</h3>
                {couponData.applicable.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No live coupon applies to this cart right now.</p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {couponData.applicable.map((coupon) => {
                      const applied = coupon.applied || codes.includes(coupon.code);
                      return (
                        <div key={coupon.code} className="flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                          <div className="min-w-0">
                            <p className="font-bold text-brand">{coupon.code}</p>
                            <p className="mt-0.5 text-sm text-slate-600">{coupon.description || "Save on your order"}</p>
                            <p className="mt-1 text-xs text-emerald-700">Saves {rupees(coupon.discount)} on this cart</p>
                          </div>
                          <button type="button" disabled={busy} onClick={() => toggleCoupon(coupon.code)} className={`h-9 shrink-0 rounded-lg px-4 text-xs font-semibold ${applied ? "border border-emerald-300 bg-white text-emerald-700" : "bg-brand text-white hover:bg-brand-dark"} disabled:opacity-50`}>
                            {applied ? "Applied" : "Apply"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {couponData.ineligible.length > 0 && (
                  <>
                    <h3 className="mt-6 text-xs font-bold uppercase tracking-wide text-slate-400">Not applicable right now</h3>
                    <div className="mt-3 space-y-2">
                      {couponData.ineligible.map((coupon) => (
                        <div key={coupon.code} className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3 opacity-70">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-600">{coupon.code}</p>
                            <p className="text-xs text-slate-400">{coupon.reason}</p>
                          </div>
                          <span className="shrink-0 text-xs text-slate-400">{coupon.type === "flat" ? `₹${coupon.value} off` : `${coupon.value}% off`}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}

            <button type="button" onClick={() => setShowCoupons(false)} className="mt-6 h-11 w-full rounded-lg border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
