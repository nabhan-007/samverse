import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api, { assetUrl } from "../api/axios";
import useAuth from "../api/auth";
import { getWishlist, toggleWishlist, addToCart as addToCartApi } from "../api/cart";
import { addGuestItem } from "../utils/guestCart";
import Reviews from "../components/Reviews";

const Stars = ({ value }) => (
  <span className="text-amber-500" aria-label={`${value} out of 5`}>
    {"★".repeat(Math.round(value))}
    <span className="text-slate-300">{"★".repeat(5 - Math.round(value))}</span>
  </span>
);

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useAuth();
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState(false);
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState("50% 50%");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data: result } = await api.get(`/products/${id}`);
        if (alive) {
          setData(result);
          setActive(0);
        }
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load this product");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (!data?.product) return;
    try {
      const key = "samverse_recently_viewed";
      const list = JSON.parse(localStorage.getItem(key) || "[]")
        .filter((item) => item._id !== data.product._id);
      list.unshift({
        _id: data.product._id,
        name: data.product.name,
        price: data.product.price,
        image: data.product.images[0]?.url,
      });
      localStorage.setItem(key, JSON.stringify(list.slice(0, 8)));
    } catch { /* storage is optional */ }
  }, [data, id]);

  useEffect(() => {
    if (!user || !data) return;
    getWishlist()
      .then((list) => setSaved(list.items.some((item) => item.productId === id)))
      .catch(() => {});
  }, [user, data, id]);

  if (loading) return <p className="py-24 text-center text-sm text-slate-500">Loading product...</p>;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-20 text-center">
        <p className="text-sm text-red-600">{error || "Product not found"}</p>
        <Link to="/products" className="mt-4 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white">Back to products</Link>
      </div>
    );
  }

  const product = data.product;
  const imageUrl = assetUrl(product.images[active]?.url);
  const soldOut = product.stock === 0;

  const onMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 100;
    const y = ((event.clientY - box.top) / box.height) * 100;
    setOrigin(`${x}% ${y}%`);
  };

  const addToCart = async () => {
    if (soldOut) return;
    if (user) {
      try {
        await addToCartApi(product._id, 1);
        setSaved(false);
      } catch {
        setNotice("Could not add to your cart");
        return;
      }
    } else {
      await addGuestItem(product);
    }
    setNotice(`${product.name} added to your cart`);
  };

  const saveForLater = async () => {
    if (!user) {
      navigate(`/signin?next=/products/${product._id}`);
      return;
    }
    const result = await toggleWishlist(product._id);
    setSaved(result.saved);
    setNotice(result.saved ? "Saved to your wishlist" : "Removed from your wishlist");
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 md:px-8">
      <nav className="text-xs text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand">Home</Link>
        <span className="mx-2">/</span>
        <Link to="/products" className="hover:text-brand">Products</Link>
        <span className="mx-2">/</span>
        <Link to={`/products?category=${product.categorySlug || product.category}`} className="hover:text-brand">{product.categoryName}</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">{product.name}</span>
      </nav>

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <div>
          <div
            className="relative aspect-square overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50 p-6"
            onMouseEnter={() => setZoom(true)}
            onMouseLeave={() => setZoom(false)}
            onMouseMove={onMove}
          >
            <img
              src={imageUrl}
              alt={product.name}
              className="h-full w-full"
              style={{ objectFit: "contain", transform: zoom ? "scale(1.8)" : "scale(1)", transformOrigin: origin, transition: zoom ? "transform 120ms ease-out" : "transform 200ms ease-out" }}
            />
            {product.discountPercent > 0 && (
              <span className="absolute left-4 top-4 rounded-full bg-[#c1121f] px-3 py-1 text-xs font-bold text-white">{product.discountPercent}% off</span>
            )}
            <span className="absolute bottom-3 right-3 rounded-full bg-slate-900/60 px-2.5 py-1 text-[10px] font-medium text-white">Hover to zoom</span>
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto">
            {product.images.map((image, index) => (
              <button
                key={image.publicId}
                onClick={() => setActive(index)}
                aria-label={`View image ${index + 1}`}
                className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-slate-50 p-1 ${index === active ? "border-brand" : "border-slate-200"}`}
              >
                <img src={assetUrl(image.url)} alt="" loading="lazy" className="h-full w-full object-contain" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-brand">{product.brand || product.categoryName}</p>
          <h1 className="mt-1 text-2xl font-bold text-ink md:text-3xl">{product.name}</h1>
          <div className="mt-2 flex items-center gap-2 text-sm">
            <Stars value={product.rating?.average || 0} />
            <span className="text-slate-500">{product.rating?.count || 0} ratings</span>
          </div>

          <div className="mt-5 flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-bold text-ink">₹{product.price}</span>
            {product.mrp > product.price && (
              <>
                <span className="text-lg text-slate-400 line-through">₹{product.mrp}</span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">You save ₹{product.mrp - product.price}</span>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">Inclusive of all taxes</p>

          <p className={`mt-5 text-sm font-semibold ${soldOut ? "text-red-600" : "text-emerald-700"}`}>
            {soldOut ? "Out of stock" : `In stock · ${product.stock} available`}
          </p>

          {notice && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={addToCart}
              disabled={soldOut}
              className="h-12 flex-1 rounded-xl bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-slate-300 md:max-w-xs"
            >
              {soldOut ? "Currently unavailable" : "Add to cart"}
            </button>
            <button
              onClick={saveForLater}
              aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
              className={`grid h-12 w-12 place-items-center rounded-xl border text-xl ${saved ? "border-rose-200 bg-rose-50 text-rose-600" : "border-slate-200 text-slate-400 hover:text-brand"}`}
            >
              {saved ? "♥" : "♡"}
            </button>
          </div>

          {product.highlights?.length > 0 && (
            <div className="mt-8">
              <h2 className="text-sm font-bold text-ink">Highlights</h2>
              <ul className="mt-3 space-y-2">
                {product.highlights.map((item) => (
                  <li key={item} className="flex gap-2 text-sm text-slate-600">
                    <span className="text-brand">•</span>{item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {product.description && (
            <div className="mt-8">
              <h2 className="text-sm font-bold text-ink">Description</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">{product.description}</p>
            </div>
          )}
        </div>
      </div>

      {data.related?.length > 0 && (
        <section className="mt-14">
          <h2 className="text-lg font-bold text-ink">You may also like</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {data.related.map((item) => (
              <Link key={item._id} to={`/products/${item._id}`} className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition hover:shadow-md">
                <img src={assetUrl(item.images[0]?.url)} alt={item.name} loading="lazy" className="aspect-square w-full bg-slate-50 object-contain p-3" />
                <div className="p-3">
                  <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
                  <p className="mt-1 text-sm font-bold text-brand">₹{item.price}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Reviews productId={product._id} rating={product.rating} user={user} />
    </div>
  );
}
