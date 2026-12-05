import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import useAuth from "../api/auth";
import api, { assetUrl } from "../api/axios";
import { getCart, removeFromCart, setQuantity } from "../api/cart";
import { getGuestCart } from "../utils/guestCart";

export default function Cart() {
  const user = useAuth();
  const [items, setItems] = useState([]);
  const [guest, setGuest] = useState([]);
  const [subtotal, setSubtotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        if (user) {
          const data = await getCart();
          if (alive) {
            setItems(data.items);
            setSubtotal(data.subtotal);
          }
        } else {
          const stored = getGuestCart();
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
          if (alive) {
            const valid = details.filter(Boolean);
            setGuest(valid);
            setSubtotal(valid.reduce((sum, p) => sum + p.price * p.quantity, 0));
          }
        }
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load your cart");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  const changeQty = async (id, delta) => {
    const item = items.find((x) => x.productId === id);
    if (!item) return;
    setNotice("");
    try {
      const data = await setQuantity(id, item.quantity + delta);
      setItems(data.items);
      setSubtotal(data.subtotal);
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not update quantity");
    }
  };

  const drop = async (id) => {
    setNotice("");
    try {
      const data = await removeFromCart(id);
      setItems(data.items);
      setSubtotal(data.subtotal);
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not remove item");
    }
  };

  const shown = user ? items : guest;
  const blocked = shown.some((item) => item.available === false);

  return (
    <div className="mx-auto w-full max-w-[1000px] px-4 py-8 md:px-8">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Your cart</h1>
      <p className="mt-1 text-sm text-slate-500">
        {user ? "Saved to your account" : "Guest cart — sign in to save it and check out"}
      </p>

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
        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_280px]">
          <div className="space-y-3">
            {shown.map((item) => (
              <div key={item.productId || item._id} className="flex gap-4 rounded-2xl border border-slate-200/80 bg-white p-4">
                <img src={assetUrl(item.image || item.images?.[0]?.url)} alt={item.name} className="h-20 w-20 shrink-0 rounded-lg object-cover" />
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
                  ) : (
                    <span className="text-sm text-slate-500">Qty {item.quantity}</span>
                  )}
                  {user && <button onClick={() => drop(item.productId)} className="text-xs font-semibold text-red-600">Remove</button>}
                </div>
              </div>
            ))}
          </div>

          <aside className="h-fit rounded-2xl border border-slate-200/80 bg-white p-5">
            <h2 className="text-sm font-bold text-ink">Order summary</h2>
            <div className="mt-4 flex justify-between text-sm text-slate-600">
              <span>Subtotal</span><span className="font-semibold text-ink">₹{subtotal}</span>
            </div>
            <div className="mt-2 flex justify-between text-sm text-slate-600">
              <span>Delivery</span><span className="text-emerald-700">Free</span>
            </div>
            <div className="mt-4 flex justify-between border-t border-slate-100 pt-4 text-base font-bold text-ink">
              <span>Total</span><span>₹{subtotal}</span>
            </div>
            <button disabled={blocked || shown.length === 0} className="mt-5 h-11 w-full rounded-lg bg-brand text-sm font-semibold text-white disabled:bg-slate-300">
              {blocked ? "Remove unavailable items" : "Checkout"}
            </button>
            <p className="mt-2 text-center text-xs text-slate-400">Checkout is a demo step this week.</p>
          </aside>
        </div>
      )}
    </div>
  );
}
