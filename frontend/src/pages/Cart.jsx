import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import useAuth from "../api/auth";
import api, { assetUrl } from "../api/axios";
import { getCart, removeFromCart, setQuantity, quoteCoupons, checkout } from "../api/cart";
import { getGuestCart } from "../utils/guestCart";

export default function Cart() {
  const user = useAuth();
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

  useEffect(() => {
    let alive = true;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        if (user) {
          const [cart, addr] = await Promise.all([
            getCart(),
            api.get("/user/addresses").then((r) => r.data.data),
          ]);
          if (!alive) return;
          setItems(cart.items);
          setAddresses(addr.addresses || addr || []);
          const def = (addr.addresses || addr || []).find((a) => a.isDefault);
          setAddressId((current) => current || def?._id || (addr.addresses || addr || [])[0]?._id || "");
        } else {
          const stored = await getGuestCart();
          const details = await Promise.all(
            stored.map(async (item) => {
              try {
                const { data } = await api.get(`/products/${item.product}`);
                return { ...data.product, quantity: item.quantity, available: data.product.stock > 0 };
              } catch {
                return null;
              }
            }),
          );
          if (alive) setGuest(details.filter(Boolean));
        }
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load your cart");
      } finally {
        if (alive) setLoading(false);
      }
    };
    queueMicrotask(() => { if (alive) run(); });
    return () => { alive = false; };
  }, [user]);

  const changeQty = async (id, delta) => {
    const item = items.find((x) => x.productId === id);
    if (!item) return;
    try {
      const data = await setQuantity(id, item.quantity + delta);
      setItems(data.items);
      setQuote(null);
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not update quantity");
    }
  };

  const drop = async (id) => {
    try {
      const data = await removeFromCart(id);
      setItems(data.items);
      setQuote(null);
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not remove item");
    }
  };

  const applyCoupon = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setNotice("");
    try {
      const next = [...codes, code.trim().toUpperCase()];
      const result = await quoteCoupons(next, addressId);
      setCodes(next);
      setQuote(result);
      setCode("");
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not apply that code");
    } finally {
      setBusy(false);
    }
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
      setItems([]);
      setQuote(null);
      setCodes([]);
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
      <div className="mx-auto w-full max-w-[700px] px-4 py-12 md:px-8">
        <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <span className="text-4xl text-emerald-600">✓</span>
          <h1 className="mt-3 text-2xl font-bold text-ink">Order placed</h1>
          <p className="mt-1 text-sm text-slate-500">Demo checkout — no payment was taken.</p>
          <p className="mt-5 text-sm text-slate-500">Order reference</p>
          <p className="mt-1 font-mono text-lg font-bold text-brand">{receipt.orderRef}</p>
          <div className="mx-auto mt-6 max-w-xs space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>₹{receipt.subtotal}</span></div>
            {receipt.totalDiscount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>−₹{receipt.totalDiscount}</span></div>}
            <div className="flex justify-between border-t border-slate-100 pt-2 font-bold"><span>Total</span><span>₹{receipt.total}</span></div>
          </div>
          <Link to="/products" className="mt-7 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white">Continue shopping</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1000px] px-4 py-8 md:px-8">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Your cart</h1>
      <p className="mt-1 text-sm text-slate-500">{user ? "Saved to your account" : "Guest cart — sign in to check out"}</p>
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
        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_300px]">
          <div className="space-y-3">
            {shown.map((item) => (
              <div key={item.productId || item._id} className="flex gap-4 rounded-2xl border border-slate-200/80 bg-white p-4">
                <img src={assetUrl(item.image || item.images?.[0]?.url)} alt={item.name} className="h-24 w-24 shrink-0 rounded-xl border border-slate-100 bg-white object-contain p-1" />
                <div className="min-w-0 flex-1">
                  <Link to={`/products/${item.productId || item._id}`} className="truncate text-sm font-semibold text-ink hover:text-brand">{item.name}</Link>
                  <p className="mt-0.5 text-sm font-bold text-brand">₹{item.price}</p>
                  {item.available === false && <p className="mt-1 text-xs font-semibold text-red-600">Unavailable — cannot be purchased</p>}
                </div>
                <div className="flex flex-col items-end justify-between gap-2">
                  {user ? (
                    <div className="flex items-center gap-2">
                      <button onClick={() => changeQty(item.productId, -1)} aria-label="Decrease quantity" className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200">−</button>
                      <span className="w-6 text-center text-sm font-semibold">{item.quantity}</span>
                      <button onClick={() => changeQty(item.productId, 1)} aria-label="Increase quantity" className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200">+</button>
                    </div>
                  ) : <span className="text-sm text-slate-500">Qty {item.quantity}</span>}
                  {user && <button onClick={() => drop(item.productId)} className="text-xs font-semibold text-red-600">Remove</button>}
                </div>
              </div>
            ))}
          </div>

          <aside className="h-fit rounded-2xl border border-slate-200/80 bg-white p-5">
            <h2 className="text-sm font-bold text-ink">Order summary</h2>

            {user && (
              <>
                <label className="mt-4 block text-xs font-medium text-slate-500">Deliver to
                  <select value={addressId} onChange={(e) => { setAddressId(e.target.value); setQuote(null); }} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand">
                    <option value="">Choose an address</option>
                    {addresses.map((a) => <option key={a._id} value={a._id}>{a.name} — {a.city}, {a.state || a.pin}</option>)}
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

                {quote && (
                  <div className="mt-3 space-y-1">
                    {quote.discounts.map((d) => (
                      <div key={d.code} className="flex items-center justify-between text-xs text-emerald-700">
                        <span>{d.code} <button onClick={() => removeCoupon(d.code)} className="text-slate-400">✕</button></span>
                        <span>−₹{d.discount}</span>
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
              <div className="flex justify-between"><span>Subtotal</span><span>₹{subtotal}</span></div>
              {discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>−₹{discount}</span></div>}
              <div className="flex justify-between"><span>Delivery</span><span className="text-emerald-700">Free</span></div>
            </div>
            <div className="mt-4 flex justify-between border-t border-slate-100 pt-4 text-base font-bold text-ink">
              <span>Total</span><span>₹{total}</span>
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
    </div>
  );
}
