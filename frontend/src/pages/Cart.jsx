import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../api/auth";
import api, { assetUrl } from "../api/axios";
import { getCart, removeFromCart, setQuantity, quoteCoupons, checkout, listApplicableCoupons, getOrderByRef } from "../api/cart";
import { getGuestCart, setGuestQuantity, removeGuestItem } from "../utils/guestCart";
import { useShop } from "../context/ShopContext";
import { rupees } from "../utils/money";

export default function Cart() {
  const user = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [guest, setGuest] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState([]);
  const [quote, setQuote] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCoupons, setShowCoupons] = useState(false);
  const [couponData, setCouponData] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const { refreshCart } = useShop();

  const load = useCallback(async (isAlive) => {
    const alive = () => !isAlive || isAlive();
    setLoading(true);
    setError("");
    try {
      if (user) {
        const [cart, addr] = await Promise.all([
          getCart(),
          api.get("/user/addresses").then((r) => r.data.data),
        ]);
        if (!alive()) return;
        setItems(cart.items);
        setAddresses(addr.addresses || addr || []);
        const def = (addr.addresses || addr || []).find((a) => a.isDefault);
        setAddressId((current) => current || def?._id || (addr.addresses || addr || [])[0]?._id || "");
        const ref = searchParams.get("order");
        if (ref) {
          try {
            const order = await getOrderByRef(ref);
            if (alive()) setReceipt(order);
          } catch { /* a stale receipt link just shows the cart */ }
        }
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
                available: product.stock > 0 && (!variant || variant.status === "active"),
              };
            } catch {
              return null;
            }
          }),
        );
        if (alive()) setGuest(details.filter(Boolean));
      }
    } catch (err) {
      if (alive()) setError(err.response?.data?.message || "Could not load your cart");
    } finally {
      if (alive()) setLoading(false);
    }
  }, [user, searchParams]);

  useEffect(() => {
    let alive = true;
    queueMicrotask(() => {
      if (alive) load(() => alive);
    });
    return () => {
      alive = false;
    };
  }, [load]);

  const changeQty = async (id, delta, variantId) => {
    const list = user ? items : guest;
    const item = list.find(
      (x) =>
        String(x.productId || x._id) === String(id) &&
        String(x.variantId || "") === String(variantId || ""),
    );
    if (!item) return;
    try {
      if (user) {
        const data = await setQuantity(id, item.quantity + delta, variantId);
        setItems(data.items);
      } else {
        const next = item.quantity + delta;
        if (next <= 0) await removeGuestItem(id, variantId);
        else await setGuestQuantity(id, next, variantId);
        await load();
      }
      setQuote(null);
      await refreshCart();
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not update quantity");
    }
  };

  const drop = async (id, variantId) => {
    try {
      if (user) {
        const data = await removeFromCart(id, variantId);
        setItems(data.items);
      } else {
        await removeGuestItem(id, variantId);
        await load();
      }
      setQuote(null);
      await refreshCart();
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not remove item");
    }
  };

  const applyCodes = async (next) => {
    setBusy(true);
    setNotice("");
    try {
      const result = await quoteCoupons(next, addressId);
      setCodes(next);
      setQuote(result);
      return true;
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not apply that code");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const applyCoupon = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    if (await applyCodes([...codes, code.trim().toUpperCase()])) setCode("");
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
      setCouponData(await listApplicableCoupons(addressId));
    } catch (err) {
      setCouponError(err.response?.data?.message || "Could not load coupons");
    } finally {
      setCouponLoading(false);
    }
  };

  const toggleCoupon = async (value) => {
    const next = codes.includes(value) ? codes.filter((c) => c !== value) : [...codes, value];
    await applyCodes(next);
  };

  const removeCoupon = async (value) => {
    const next = codes.filter((c) => c !== value);
    setCodes(next);
    if (next.length === 0) return setQuote(null);
    try {
      setQuote(await quoteCoupons(next, addressId));
    } catch {
      setQuote(null);
    }
  };

  const placeOrder = async () => {
    setBusy(true);
    setNotice("");
    try {
      const result = await checkout(codes, addressId);
      setReceipt(result);
      navigate(`/cart?order=${result.orderRef}`, { replace: true });
      setItems([]);
      setQuote(null);
      setCodes([]);
      await refreshCart();
    } catch (err) {
      setNotice(err.response?.data?.message || "Checkout failed");
    } finally {
      setBusy(false);
    }
  };

  const shown = user ? items : guest;
  const subtotal = quote ? quote.subtotal : (user ? items.filter((i) => i.available).reduce((s, i) => s + i.lineTotal, 0) : guest.reduce((s, p) => s + p.price * p.quantity, 0));
  const discount = quote?.totalDiscount || 0;
  const total = quote ? quote.total : subtotal;
  const blocked = shown.some((item) => item.available === false);
  const unavailableAddress = user && !addressId;

  if (receipt) {
    return (
      <div className="mx-auto w-full max-w-[760px] px-4 py-10 md:px-8">
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-emerald-50 text-xl font-bold text-emerald-600">✓</span>
              <div>
                <h1 className="text-2xl font-bold text-ink">Order placed</h1>
                <p className="mt-0.5 text-sm text-slate-500">Demo order. No payment was taken.</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Order reference</p>
              <p className="font-mono text-sm font-bold text-brand">{receipt.orderRef}</p>
            </div>
          </div>

          {receipt.items?.length > 0 && (
            <div className="mt-5 space-y-3">
              {receipt.items.map((item) => (
                <div key={`${item.productId}-${item.variantId || ""}`} className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-slate-700">{item.name} <span className="text-slate-400">× {item.quantity}</span></span>
                  <span className="font-medium text-ink">{rupees(item.lineTotal)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 space-y-2 border-t border-slate-100 pt-4 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{rupees(receipt.subtotal)}</span></div>
            {receipt.discounts?.map((d) => (
              <div key={d.code} className="flex justify-between text-emerald-700"><span>Coupon {d.code}</span><span>−{rupees(d.discount)}</span></div>
            ))}
            {!receipt.discounts?.length && receipt.totalDiscount > 0 && (
              <div className="flex justify-between text-emerald-700"><span>Discount</span><span>−{rupees(receipt.totalDiscount)}</span></div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-2 font-bold text-ink"><span>Total</span><span>{rupees(receipt.total)}</span></div>
          </div>

          {receipt.address && (
            <div className="mt-6 rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <p className="font-semibold text-ink">Delivery address</p>
              <p className="mt-1 text-slate-600">
                {receipt.address.name}
                {receipt.address.city ? `, ${receipt.address.city}` : ""}
                {receipt.address.state ? `, ${receipt.address.state}` : ""}
                {receipt.address.pin ? ` ${receipt.address.pin}` : ""}
              </p>
            </div>
          )}

          <Link to="/products" className="mt-7 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">Continue shopping</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-8 md:px-8 xl:px-10">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Your cart</h1>
      <p className="mt-1 text-sm text-slate-500">{user ? "Saved to your account" : "Guest cart. Sign in to check out."}</p>
      <p className="mt-2 text-sm"><Link to="/coupons" className="font-semibold text-brand hover:underline">See live coupons →</Link></p>

      {!user && (
        <p className="mt-4 rounded-lg bg-blue-50 px-4 py-3 text-sm text-blue-700">
          <Link to="/signin" className="font-semibold underline">Sign in</Link> to merge these items into your account.
        </p>
      )}
      {error && <p className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}
      {notice && <p className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{notice}</p>}

      {loading ? (
        <p className="py-20 text-center text-sm text-slate-500">Loading cart...</p>
      ) : shown.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white py-20 text-center">
          <p className="text-sm text-slate-500">Your cart is empty</p>
          <Link to="/products" className="mt-4 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white">Browse products</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-3">
            {shown.map((item) => {
              const lineKey = `${item.productId || item._id}-${item.variantId || ""}`;
              return (
              <div key={lineKey} className="flex gap-4 rounded-2xl border border-slate-200/80 bg-white p-4">
                <img src={assetUrl(item.image || item.images?.[0]?.url)} alt={item.name} className="h-24 w-24 shrink-0 rounded-xl border border-slate-100 bg-white object-contain p-1" />
                <div className="min-w-0 flex-1">
                  <Link to={`/products/${item.productId || item._id}`} className="truncate text-sm font-semibold text-ink hover:text-brand">{item.name}</Link>
                  {item.variantLabel && <p className="mt-0.5 text-xs text-slate-500">{item.variantLabel}</p>}
                  <p className="mt-0.5 text-sm font-bold text-brand">{rupees(item.price)}</p>
                  {item.available === false && <p className="mt-1 text-xs font-semibold text-red-600">Unavailable. Cannot be purchased.</p>}
                </div>
                <div className="flex flex-col items-end justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button onClick={() => changeQty(item.productId || item._id, -1, item.variantId)} aria-label="Decrease quantity" className="grid h-11 w-11 place-items-center rounded-lg border border-slate-200 text-xl font-bold">−</button>
                    <span className="w-8 text-center text-base font-semibold">{item.quantity}</span>
                    <button onClick={() => changeQty(item.productId || item._id, 1, item.variantId)} aria-label="Increase quantity" className="grid h-11 w-11 place-items-center rounded-lg border border-slate-200 text-xl font-bold">+</button>
                  </div>
                  <button onClick={() => drop(item.productId || item._id, item.variantId)} className="py-1 text-sm font-semibold text-red-600">Remove</button>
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
                  <select value={addressId} onChange={(e) => { setAddressId(e.target.value); setQuote(null); }} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand">
                    <option value="">Choose an address</option>
                    {addresses.map((a) => <option key={a._id} value={a._id}>{a.name}, {a.city}, {a.state || a.pin}</option>)}
                  </select>
                </label>

                <form onSubmit={applyCoupon} className="mt-4">
                  <label className="text-xs font-medium text-slate-500">Coupon code
                    <div className="mt-1 flex gap-2">
                      <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. EID50" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm uppercase outline-none focus:border-brand" />
                      <button type="submit" disabled={busy || !code.trim()} className="h-10 rounded-lg border border-brand px-3 text-xs font-semibold text-brand disabled:opacity-40">Apply</button>
                    </div>
                  </label>
                </form>
                <button type="button" onClick={openCoupons} className="mt-2 text-xs font-semibold text-brand hover:underline">View applicable coupons</button>

                {quote && (
                  <div className="mt-3 space-y-1">
                    {quote.discounts.map((d) => (
                      <div key={d.code} className="flex items-center justify-between text-xs text-emerald-700">
                        <span>{d.code} <button onClick={() => removeCoupon(d.code)} className="text-slate-400">✕</button></span>
                        <span>−{rupees(d.discount)}</span>
                      </div>
                    ))}
                    {quote.rejected.map((r) => (
                      <p key={r.code} className="text-xs text-red-600">{r.code}: {r.reason}</p>
                    ))}
                  </div>
                )}
              </>
            )}

            <div className="mt-4 space-y-2 text-sm text-slate-600">
              <div className="flex justify-between"><span>Subtotal</span><span>{rupees(subtotal)}</span></div>
              {discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>−{rupees(discount)}</span></div>}
              <div className="flex justify-between"><span>Delivery</span><span className="text-emerald-700">Free</span></div>
            </div>
            <div className="mt-4 flex justify-between border-t border-slate-100 pt-4 text-base font-bold text-ink">
              <span>Total</span><span>{rupees(total)}</span>
            </div>
            <button
              onClick={placeOrder}
              disabled={!user || blocked || unavailableAddress || busy}
              className="mt-5 h-11 w-full rounded-lg bg-brand text-sm font-semibold text-white disabled:bg-slate-300"
            >
              {busy ? "Working..." : user ? "Place demo order" : "Sign in to checkout"}
            </button>
            <p className="mt-2 text-center text-xs text-slate-400">No payment is taken in this demo.</p>
          </aside>
        </div>
      )}

      {showCoupons && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label="Applicable coupons">
          <div className="mx-auto w-full max-w-[640px] rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-ink">Coupons for this cart</h2>
                <p className="mt-1 text-sm text-slate-500">Applicable coupons first. Applying one re-checks stacking rules.</p>
              </div>
              <button type="button" onClick={() => setShowCoupons(false)} aria-label="Close coupons" className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:text-ink">✕</button>
            </div>

            {couponError && <p className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{couponError}</p>}

            {couponLoading ? (
              <p className="py-10 text-center text-sm text-slate-500">Loading coupons...</p>
            ) : couponData && (
              <>
                <h3 className="mt-6 text-xs font-bold uppercase tracking-wide text-emerald-700">Can apply now</h3>
                {couponData.applicable.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No live coupon applies to this cart right now.</p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {couponData.applicable.map((coupon) => {
                      const applied = codes.includes(coupon.code);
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
