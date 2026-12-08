import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import useAuth from "../api/auth";
import { assetUrl } from "../api/axios";
import { getWishlist, removeFromWishlist } from "../api/cart";
import { useShop } from "../context/ShopContext";
import { rupees } from "../utils/money";

export default function Wishlist() {
  const user = useAuth();
  const { addToCart, refreshWishlist } = useShop();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      try {
        const data = await getWishlist();
        if (alive) setItems(data.items);
      } catch {
        if (alive) setNotice("Could not load your wishlist");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  if (!user) return <Navigate to="/signin" replace />;

  const moveToCart = async (id, name) => {
    setNotice("");
    try {
      await addToCart({ _id: id }, 1);
      setItems((list) => list.filter((item) => item.productId !== id));
      setNotice(`${name} moved to your cart`);
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not add to cart");
    }
  };

  const drop = async (id) => {
    await removeFromWishlist(id).catch(() => {});
    setItems((list) => list.filter((item) => item.productId !== id));
    await refreshWishlist();
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-8 md:px-8 xl:px-10">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Your wishlist</h1>
      {notice && <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">{notice}</p>}
      {loading ? (
        <p className="py-20 text-center text-sm text-slate-500">Loading wishlist...</p>
      ) : items.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white py-20 text-center">
          <p className="text-sm text-slate-500">Nothing saved yet</p>
          <Link to="/products" className="mt-4 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white">Browse products</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <div key={item.productId} className="flex gap-4 rounded-2xl border border-slate-200/80 bg-white p-4">
              <img src={assetUrl(item.image)} alt={item.name} className="h-24 w-24 shrink-0 rounded-xl border border-slate-100 bg-white object-contain p-1" />
              <div className="min-w-0 flex-1">
                <Link to={`/products/${item.productId}`} className="truncate text-sm font-semibold text-ink hover:text-brand">{item.name}</Link>
                <p className="mt-0.5 text-sm font-bold text-brand">{rupees(item.price)}</p>
                <div className="mt-2 flex gap-3">
                  <button onClick={() => moveToCart(item.productId, item.name)} className="text-xs font-semibold text-brand">Add to cart</button>
                  <button onClick={() => drop(item.productId)} className="text-xs font-semibold text-slate-400">Remove</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
