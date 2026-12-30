import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api, { assetUrl } from "../api/axios";
import useAuth from "../api/auth";
import { useShop } from "../context/ShopContext";
import ProductCard from "../components/ProductCard";
import Reviews from "../components/Reviews";
import PageLoader from "../components/PageLoader";
import { rupees } from "../utils/money";
import { toast } from "../utils/toast";
import { applicableOffers as selectOffers } from "../utils/offers";
import {
  availableStorages,
  chooseColour as pickColour,
  chooseStorage as pickStorage,
  colourSwatch,
  initialVariant,
  soldOutColour,
  variantColours,
  variantStorages,
} from "../utils/variant";

// Blocked or unlisted products send the shopper back to the listing on load and on actions.
const redirectIfUnavailable = (err, navigate) => {
  if (err?.response?.data?.code !== "PRODUCT_UNAVAILABLE") return false;
  toast(err.response.data.message || "This product is not available");
  navigate("/products", { replace: true });
  return true;
};

const Stars = ({ value }) => (
  <span className="text-amber-500" role="img" aria-label={`${value} out of 5`}>
    {"★".repeat(Math.round(value))}
    <span className="text-slate-300" aria-hidden="true">{"★".repeat(5 - Math.round(value))}</span>
  </span>
);

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useAuth();
  const { cartItems, wishlistIds, addToCart: shopAddToCart, changeQuantity, toggleWishlist } = useShop();
  const [data, setData] = useState(null);
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState("50% 50%");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [descOpen, setDescOpen] = useState(false);
  const [coupons, setCoupons] = useState([]);
  const [couponsError, setCouponsError] = useState("");
  const [couponsReload, setCouponsReload] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const actionsRef = useRef(null);
  const mounted = useRef(false);
  const [stickyVisible, setStickyVisible] = useState(false);
  const [mobile, setMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.("(max-width: 1023px)").matches,
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const media = window.matchMedia("(max-width: 1023px)");
    const onChange = () => setMobile(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!mobile || loading || !data || typeof IntersectionObserver === "undefined") return undefined;
    const node = actionsRef.current;
    if (!node) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      setStickyVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [mobile, loading, data]);

  useEffect(() => {
    let alive = true;
    api
      .get("/products/coupons")
      .then(({ data }) => {
        if (alive) setCoupons(data.data?.coupons || []);
      })
      .catch((err) => {
        if (alive) setCouponsError(err.response?.data?.message || "Could not load coupons");
      });
    return () => {
      alive = false;
    };
  }, [couponsReload]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      let redirected = false;
      try {
        const { data: result } = await api.get(`/products/${id}`);
        if (alive) {
          setData(result);
          setActive(0);
          setSelectedVariantId("");
        }
      } catch (err) {
        if (!alive) return;
        if (redirectIfUnavailable(err, navigate)) {
          redirected = true;
          return;
        }
        setError(err.response?.data?.message || "Could not load this product");
      } finally {
        if (alive && !redirected) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, navigate]);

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

  if (loading) return <PageLoader label="Loading product" className="py-24" />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-20 text-center">
        <p role="alert" className="text-sm text-red-600">{error || "Product not found"}</p>
        <Link to="/products" className="mt-4 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white">Back to products</Link>
      </div>
    );
  }

  const product = data.product;
  const variants = product.variants || [];
  const colours = variantColours(variants);
  const storages = variantStorages(variants);
  const selected =
    variants.find((variant) => String(variant._id) === String(selectedVariantId)) ||
    initialVariant(variants);
  const variantId = selected?._id || null;
  const selectedColour = selected?.attributes?.colour || "";
  const selectedStorage = selected?.attributes?.storage || "";
  const showColours = colours.length > 1;
  const showStorages = storages.length > 1;
  const legacyOptions = variants.length > 1 && !showColours && !showStorages;
  const price = selected?.price ?? product.price;
  const mrp = selected?.mrp ?? product.mrp;
  const stock = selected?.stock ?? product.stock;
  const offer = mrp > price && mrp ? Math.round(((mrp - price) / mrp) * 100) : 0;
  const ownImages = selected?.images || [];
  const galleryImages = product.images || [];
  const ownIds = new Set(ownImages.map((image) => image.publicId).filter(Boolean));
  const images =
    ownImages.length === 0
      ? galleryImages
      : ownImages.length >= 3
        ? ownImages
        : [
            ...ownImages,
            ...galleryImages.filter((image) => !ownIds.has(image.publicId)),
          ].slice(0, 3);
  const imageIndex = Math.min(Math.max(active, 0), Math.max(images.length - 1, 0));
  const imageUrl = assetUrl(images[imageIndex]?.url);
  const soldOut = stock === 0;

  const onMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 100;
    const y = ((event.clientY - box.top) / box.height) * 100;
    setOrigin(`${x}% ${y}%`);
  };

  const qty = cartItems.reduce((sum, item) => {
    if (String(item.productId) !== String(product._id)) return sum;
    const lineVariant = item.variantId || String(product.defaultVariantId || "");
    return lineVariant === String(variantId || "") ? sum + item.quantity : sum;
  }, 0);
  const saved = wishlistIds.includes(String(product._id));

  const changeVariant = (next) => {
    if (!next) return;
    setSelectedVariantId(String(next._id));
    setActive(0);
    setZoom(false);
  };

  const onColour = (colour) => changeVariant(pickColour(variants, selected, colour));

  const onStorage = (storage) => changeVariant(pickStorage(variants, selected, storage));

  const addToCart = async () => {
    if (soldOut) return;
    try {
      await shopAddToCart(product, 1, variantId);
    } catch (err) {
      if (mounted.current && redirectIfUnavailable(err, navigate)) return;
      setNotice({ text: err.response?.data?.message || "Could not add to your cart", error: true });
      return;
    }
    setNotice({ text: `${product.name}${selected?.label ? ` (${selected.label})` : ""} added to your cart`, error: false });
  };

  const changeQty = async (next) => {
    try {
      await changeQuantity(product._id, next, variantId);
    } catch (err) {
      if (mounted.current && redirectIfUnavailable(err, navigate)) return;
      setNotice({ text: err.response?.data?.message || "Could not update quantity", error: true });
    }
  };

  const buyNow = async () => {
    if (soldOut) return;
    try {
      if (qty === 0) await shopAddToCart(product, 1, variantId);
    } catch (err) {
      if (mounted.current && redirectIfUnavailable(err, navigate)) return;
      setNotice({ text: err.response?.data?.message || "Could not add to your cart", error: true });
      return;
    }
    navigate("/checkout");
  };

  const offerLabel = (c) =>
    c.type === "percent"
      ? `${c.value}% off${c.maxDiscount ? ` up to ${rupees(c.maxDiscount)}` : ""}`
      : `${rupees(c.value)} off`;

  const saveForLater = async () => {
    if (!user) {
      navigate(`/signin?next=/products/${product._id}`);
      return;
    }
    try {
      const nowSaved = await toggleWishlist(product._id);
      setNotice({ text: nowSaved ? "Saved to your wishlist" : "Removed from your wishlist", error: false });
    } catch {
      setNotice({ text: "Could not update your wishlist", error: true });
    }
  };

  const specs = product.specs || {};
  const specGroups = [
    {
      title: "Display",
      rows: [
        ["Size", specs.displaySize ? `${specs.displaySize} inch` : null],
        ["Type", specs.displayType],
        ["Refresh rate", specs.refreshRate ? `${specs.refreshRate}Hz` : null],
        ["Resolution", specs.resolution],
      ],
    },
    {
      title: "Performance",
      rows: [
        ["Chipset", specs.chipset],
        ["RAM", specs.ramGB?.length ? specs.ramGB.map((v) => `${v} GB`).join(" / ") : null],
        ["Storage", specs.storageGB?.length ? specs.storageGB.map((v) => (v >= 1024 ? `${v / 1024} TB` : `${v} GB`)).join(" / ") : null],
        ["Operating system", specs.os],
      ],
    },
    {
      title: "Camera",
      rows: [["Camera", specs.cameraMP?.length ? specs.cameraMP.map((v) => `${v}MP`).join(" + ") : null]],
    },
    {
      title: "Battery",
      rows: [["Capacity", specs.batteryMah ? `${specs.batteryMah} mAh` : null]],
    },
    {
      title: "Connectivity",
      rows: [
        ["Network", [specs.network5g && "5G", specs.network4g && "4G"].filter(Boolean).join(" / ") || null],
        ["Wi-Fi", specs.wifi],
        ["Bluetooth", specs.bluetooth ? `v${specs.bluetooth}` : null],
        ["NFC", specs.nfc === true ? "Yes" : null],
        ["Dual SIM", specs.dualSim === true ? "Yes" : null],
      ],
    },
    {
      title: "Body & features",
      rows: [
        ["Weight", specs.weightGrams ? `${specs.weightGrams} g` : null],
        ["Water resistance", specs.waterResistance],
        ["Fingerprint", specs.fingerprint === true ? "Yes" : null],
        ["Special features", specs.specialFeatures?.length ? specs.specialFeatures.join(", ") : null],
        ["Cash on delivery", product.codEligible ? "Available" : null],
      ],
    },
  ].map((group) => ({ ...group, rows: group.rows.filter(([, value]) => value) })).filter((group) => group.rows.length > 0);

  const applicableOffers = selectOffers(coupons, product);
  const showSticky = Boolean(mobile && stickyVisible);

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-8 pb-24 md:px-8 lg:pb-8 xl:px-10">
      <nav className="text-xs text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand">Home</Link>
        <span className="mx-2" aria-hidden="true">/</span>
        <Link to="/products" className="hover:text-brand">Products</Link>
        <span className="mx-2" aria-hidden="true">/</span>
        <Link to={`/products?category=${product.categorySlug || product.category}`} className="hover:text-brand">{product.categoryName}</Link>
        <span className="mx-2" aria-hidden="true">/</span>
        <span className="text-slate-700" aria-current="page">{product.name}</span>
      </nav>

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-2">
        <div className="flex items-start gap-3 lg:sticky lg:top-24">
          <div className="flex max-h-[340px] shrink-0 flex-col gap-2 overflow-y-auto pb-1 pr-0.5 sm:max-h-[520px] lg:max-h-[660px]" role="group" aria-label="Product images">
            {images.map((image, index) => (
              <button
                key={`${image.publicId}-${index}`}
                onClick={() => setActive(index)}
                aria-label={`View image ${index + 1}`}
                aria-pressed={index === imageIndex}
                className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 bg-white p-1 lg:h-16 lg:w-16 ${index === imageIndex ? "border-brand" : "border-slate-200 hover:border-slate-400"}`}
              >
                <img src={assetUrl(image.url)} alt="" loading="lazy" className="h-full w-full object-contain" />
              </button>
            ))}
          </div>
          <div className="relative aspect-square min-w-0 flex-1 overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
            <div
              className={`absolute inset-0 p-3 ${zoom ? "cursor-zoom-out" : "cursor-zoom-in"}`}
              onClick={() => setZoom((z) => !z)}
              onMouseMove={onMove}
              role="button"
              aria-label={`${zoom ? "Zoom out" : "Zoom in"}: ${product.name}`}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setZoom((z) => !z);
                }
              }}
            >
              <img
                src={imageUrl}
                alt={product.name}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                draggable={false}
                className="h-full w-full"
                style={{ objectFit: "contain", transform: zoom ? "scale(1.8)" : "scale(1)", transformOrigin: origin, transition: zoom ? "transform 120ms ease-out" : "transform 200ms ease-out" }}
              />
            </div>
            <div className="pointer-events-none absolute left-4 top-4 flex flex-col items-start gap-1.5">
              {product.homePlacement === "deal" && (
                <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-bold text-white shadow-sm">Deal of the Day</span>
              )}
              {product.homePlacement === "bestseller" && (
                <span className="rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-ink shadow-sm">Bestseller</span>
              )}
              {product.homePlacement === "featured" && (
                <span className="rounded-full bg-brand px-3 py-1 text-xs font-bold text-white shadow-sm">Featured</span>
              )}
              {offer > 0 && (
                <span className="rounded-full bg-[#c1121f] px-3 py-1 text-xs font-bold text-white shadow-sm">{offer}% off</span>
              )}
            </div>
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoom(false);
                    setActive((imageIndex - 1 + images.length) % images.length);
                  }}
                  aria-label="Previous image"
                  className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow transition hover:bg-white"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m14 6-6 6 6 6" /></svg>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoom(false);
                    setActive((imageIndex + 1) % images.length);
                  }}
                  aria-label="Next image"
                  className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow transition hover:bg-white"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m10 6 6 6-6 6" /></svg>
                </button>
              </>
            )}
            <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-slate-900/60 px-2.5 py-1 text-[10px] font-medium text-white">{imageIndex + 1} / {images.length}</span>
            <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-900/60 px-2.5 py-1 text-[10px] font-medium text-white">{zoom ? "Click to zoom out" : "Click to zoom"}</span>
          </div>
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-brand">{product.categoryName}</p>
          <h1 className="mt-1 text-2xl font-bold text-ink md:text-3xl">{product.name}</h1>
          <div className="mt-2 flex items-center gap-2 text-sm">
            <Stars value={product.rating?.average || 0} />
            <span className="text-slate-500">
              {product.rating?.count || 0} {product.rating?.count === 1 ? "rating" : "ratings"}
            </span>
          </div>

          {showColours && (
            <div className="mt-5" role="group" aria-label="Colour">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Colour</span>
                <span className="text-sm font-semibold text-ink">{selectedColour}</span>
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {colours.map((colour) => {
                  const chosen = colour === selectedColour;
                  const swatch =
                    variants
                      .filter((variant) => (variant.attributes?.colour || "") === colour)
                      .map(colourSwatch)
                      .find(Boolean) || "";
                  const gone = soldOutColour(variants, colour);
                  const label = `${colour}${gone ? " (sold out)" : ""}`;
                  if (!swatch) {
                    return (
                      <button
                        key={colour}
                        type="button"
                        title={colour}
                        aria-label={label}
                        aria-pressed={chosen}
                        onClick={() => onColour(colour)}
                        className={`h-10 rounded-full border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
                          chosen
                            ? "border-brand bg-brand/5 text-brand ring-2 ring-brand ring-offset-1"
                            : "border-slate-300 bg-white text-slate-700 hover:border-slate-500"
                        } ${gone ? "line-through opacity-55" : ""}`}
                      >
                        {colour}
                      </button>
                    );
                  }
                  return (
                    <button
                      key={colour}
                      type="button"
                      title={colour}
                      aria-label={label}
                      aria-pressed={chosen}
                      onClick={() => onColour(colour)}
                      className={`relative grid h-10 w-10 place-items-center rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
                        chosen ? "border-brand ring-2 ring-brand ring-offset-2" : "border-slate-300 hover:border-slate-500"
                      } ${gone ? "opacity-55" : ""}`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-7 w-7 rounded-full border border-black/10"
                        style={{ backgroundColor: swatch }}
                      />
                      {gone && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute h-0.5 w-7 rotate-45 rounded bg-slate-600"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {showStorages && (
            <div className="mt-5" role="group" aria-label="Storage">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Storage</span>
                <span className="text-sm font-semibold text-ink">{selectedStorage}</span>
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {storages.map((storage) => {
                  const chosen = storage === selectedStorage;
                  const exists = variants.some(
                    (variant) =>
                      (variant.attributes?.colour || "") === selectedColour &&
                      (variant.attributes?.storage || "") === storage,
                  );
                  const inStock = availableStorages(variants, selectedColour).includes(storage);
                  const disabled = !inStock;
                  const status = !exists ? "unavailable" : !inStock ? "sold out" : "";
                  const label = status ? `${storage} (${status})` : storage;
                  return (
                    <button
                      key={storage}
                      type="button"
                      aria-label={label}
                      aria-pressed={chosen}
                      disabled={disabled}
                      onClick={() => onStorage(storage)}
                      className={`h-10 rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
                        chosen
                          ? "border-brand bg-brand/5 text-brand ring-1 ring-brand"
                          : "border-slate-300 bg-white text-slate-700 hover:border-slate-500"
                      } ${disabled ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 line-through hover:border-slate-200" : ""}`}
                    >
                      {storage}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {legacyOptions && (
            <div className="mt-5" role="group" aria-label="Option">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Choose an option</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {variants.map((variant) => {
                  const chosen = String(variant._id) === String(variantId);
                  const gone = variant.stock === 0;
                  return (
                    <button
                      key={variant._id}
                      type="button"
                      onClick={() => changeVariant(variant)}
                      aria-pressed={chosen}
                      className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                        chosen
                          ? "border-brand bg-brand/5 text-brand ring-1 ring-brand"
                          : "border-slate-300 bg-white text-slate-700 hover:border-slate-500"
                      } ${gone ? "opacity-60" : ""}`}
                    >
                      {variant.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-bold text-ink">{rupees(price)}</span>
            {mrp > price && (
              <>
                <span className="text-lg text-slate-600 line-through">{rupees(mrp)}</span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">You save {rupees(mrp - price)}</span>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">Inclusive of all taxes</p>
          {product.saleEndsAt && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              Offer ends {new Date(product.saleEndsAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            </p>
          )}

          <p className={`mt-5 text-sm font-semibold ${soldOut ? "text-red-600" : stock <= 5 ? "text-amber-700" : "text-emerald-700"}`}>
            {soldOut ? "Out of stock" : stock <= 5 ? `Only ${stock} left in stock` : `In stock · ${stock} available`}
          </p>

          {notice && <p role={notice.error ? "alert" : "status"} className={`mt-3 rounded-lg px-3 py-2 text-sm ${notice.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{notice.text}</p>}

          <div
            ref={actionsRef}
            className="mt-5 flex flex-wrap items-center gap-3"
            inert={showSticky ? true : undefined}
            aria-hidden={showSticky || undefined}
          >
            {soldOut ? (
              <button disabled className="h-12 flex-1 cursor-not-allowed rounded-xl bg-slate-300 text-sm font-semibold text-white md:max-w-xs">
                Currently unavailable
              </button>
            ) : qty > 0 ? (
              <>
                <div className="flex h-12 flex-1 items-center justify-between rounded-xl border border-brand/40 bg-brand/5 px-1 md:max-w-[220px]">
                  <button type="button" onClick={() => changeQty(qty - 1)} aria-label="Decrease quantity" className="grid h-11 w-12 place-items-center rounded-lg text-xl font-bold text-brand">−</button>
                  <span className="text-sm font-bold text-ink" aria-label={`${qty} in cart`}>{qty} in cart</span>
                  <button type="button" onClick={() => changeQty(qty + 1)} aria-label="Increase quantity" className="grid h-11 w-12 place-items-center rounded-lg text-xl font-bold text-brand">+</button>
                </div>
                <button onClick={buyNow} className="h-12 flex-1 rounded-xl border border-brand bg-white text-sm font-semibold text-brand transition hover:bg-brand/5 md:max-w-[220px]">
                  Buy now
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={addToCart}
                  className="h-12 flex-1 rounded-xl bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark md:max-w-[220px]"
                >
                  Add to cart
                </button>
                <button onClick={buyNow} className="h-12 flex-1 rounded-xl border border-brand bg-white text-sm font-semibold text-brand transition hover:bg-brand/5 md:max-w-[220px]">
                  Buy now
                </button>
              </>
            )}
            <button
              onClick={saveForLater}
              aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
              aria-pressed={saved}
              className={`grid h-12 w-12 place-items-center rounded-xl border ${saved ? "border-rose-200 bg-rose-50 text-rose-600" : "border-slate-200 text-slate-400 hover:text-brand"}`}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8">
                <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
              </svg>
            </button>
          </div>
          <p className="mt-4 text-sm text-slate-600">
            <span className="font-semibold text-ink">Free delivery.</span>
            {product.codEligible ? " Cash on delivery is available for this product." : ""}
          </p>

          {couponsError && (
            <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-red-600">
              <span>{couponsError}</span>
              <button
                type="button"
                onClick={() => {
                  setCouponsError("");
                  setCouponsReload((n) => n + 1);
                }}
                className="font-semibold text-brand underline"
              >
                Retry
              </button>
            </div>
          )}

          {applicableOffers.length > 0 && (
            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-start gap-2">
                <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0 text-brand" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20.6 13.4 12.4 21.6a2 2 0 0 1-2.8 0L3 15a2 2 0 0 1 0-2.8l8.2-8.2a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v6.4a2 2 0 0 1-.4 1.6Z" />
                  <circle cx="16.5" cy="7.5" r="1.2" />
                </svg>
                <div>
                  <h2 className="text-sm font-semibold text-ink">Available offers</h2>
                  <p className="mt-0.5 text-xs text-slate-600">Use 1 coupon per order — coupons cannot be stacked.</p>
                </div>
              </div>
              <div className="mt-3 divide-y divide-slate-200/80">
                {applicableOffers.map((c) => {
                  const detail = [c.description, c.minCartValue ? `Min. order ${rupees(c.minCartValue)}` : ""]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <div key={c.code} className="space-y-1 py-3 first:pt-2.5 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">{offerLabel(c)}</span>
                        <span className="select-all rounded-md border border-brand/15 bg-brand/10 px-2 py-0.5 font-mono text-xs font-semibold tracking-wide text-brand">{c.code}</span>
                      </div>
                      {detail && <p className="text-xs leading-relaxed text-slate-600">{detail}</p>}
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-slate-500">Apply the code in your cart before placing the order.</p>
            </div>
          )}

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
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {!descOpen && product.description.length > 220
                  ? `${product.description.slice(0, 220).trimEnd()}...`
                  : product.description}
              </p>
              {product.description.length > 220 && (
                <button
                  type="button"
                  onClick={() => setDescOpen((v) => !v)}
                  aria-expanded={descOpen}
                  className="mt-2 text-sm font-medium text-brand hover:underline"
                >
                  {descOpen ? "View less" : "View more"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {specGroups.length > 0 && (
        <section className="mt-14">
          <h2 className="text-lg font-bold text-ink">Specifications</h2>
          <div className="mt-4 grid items-start gap-3 sm:grid-cols-2">
            {[specGroups.slice(0, Math.ceil(specGroups.length / 2)), specGroups.slice(Math.ceil(specGroups.length / 2))].map((column, colIndex) => (
              <div key={colIndex} className="space-y-3">
                {column.map((group, groupIndex) => (
                  <details
                    key={group.title}
                    open={colIndex === 0 && groupIndex === 0}
                    className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-slate-300"
                  >
                    <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left text-[15px] font-semibold text-ink transition-colors hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand [&::-webkit-details-marker]:hidden">
                      {group.title}
                      <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 transition-colors group-hover:bg-slate-200/70 group-hover:text-slate-700 group-open:bg-brand/10 group-open:text-brand">
                        <svg viewBox="0 0 24 24" className="h-4 w-4 transition-transform duration-200 ease-out group-open:rotate-180 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </span>
                    </summary>
                    <dl className="border-t border-slate-100">
                      {group.rows.map(([label, value]) => (
                        <div key={label} className="grid grid-cols-[120px_1fr] gap-3 border-b border-slate-100 px-4 py-2 last:border-b-0">
                          <dt className="text-sm text-slate-500">{label}</dt>
                          <dd className="text-sm font-medium text-ink">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      {data.related?.length > 0 && (
        <section className="mt-14">
          <h2 className="text-lg font-bold text-ink">You may also like</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {data.related.map((item) => (
              <ProductCard key={item._id} product={item} />
            ))}
          </div>
        </section>
      )}

      <Reviews productId={product._id} rating={product.rating} user={user} />

      {showSticky && (
        <div
          role="region"
          aria-label="Quick purchase"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden"
        >
          <div className="mx-auto flex max-w-[720px] items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-slate-500">{product.name}</p>
              <p className="text-base font-bold text-ink">{rupees(price)}</p>
            </div>
            {soldOut ? (
              <button type="button" disabled className="h-11 shrink-0 cursor-not-allowed rounded-xl bg-slate-300 px-4 text-sm font-semibold text-white">
                Currently unavailable
              </button>
            ) : qty > 0 ? (
              <>
                <div className="flex h-11 shrink-0 items-center rounded-xl border border-brand/40 bg-brand/5">
                  <button type="button" onClick={() => changeQty(qty - 1)} aria-label="Decrease quantity" className="grid h-11 w-10 place-items-center text-lg font-bold text-brand">−</button>
                  <span className="min-w-6 text-center text-sm font-bold text-ink">{qty}</span>
                  <button type="button" onClick={() => changeQty(qty + 1)} aria-label="Increase quantity" className="grid h-11 w-10 place-items-center text-lg font-bold text-brand">+</button>
                </div>
                <button type="button" onClick={buyNow} className="h-11 shrink-0 rounded-xl border border-brand bg-white px-4 text-sm font-semibold text-brand">
                  Buy now
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={addToCart} className="h-11 shrink-0 rounded-xl bg-brand px-4 text-sm font-semibold text-white">
                  Add to cart
                </button>
                <button type="button" onClick={buyNow} className="h-11 shrink-0 rounded-xl border border-brand bg-white px-4 text-sm font-semibold text-brand">
                  Buy now
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
