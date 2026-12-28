import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";
import PageLoader from "../components/PageLoader";
import { rupees } from "../utils/money";

export default function Coupons() {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [copied, setCopied] = useState("");
  const [copyError, setCopyError] = useState("");

  const retry = () => {
    setLoading(true);
    setError("");
    setReload((n) => n + 1);
  };

  useEffect(() => {
    let alive = true;
    api.get("/products/coupons")
      .then(({ data }) => { if (alive) setCoupons(data.data.coupons); })
      .catch((err) => { if (alive) setError(err.response?.data?.message || "Could not load coupons"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [reload]);

  const copy = async (code) => {
    setCopyError("");
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied((current) => (current === code ? "" : current)), 1600);
    } catch {
      setCopied("");
      setCopyError(code);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[900px] px-4 py-8 md:px-8">
      <nav className="text-xs text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand">Home</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">Offers</span>
      </nav>
      <h1 className="mt-3 text-2xl font-bold text-ink md:text-3xl">Offers &amp; coupons</h1>
      <p className="mt-1 text-sm text-slate-500">Copy a code and apply it in your cart. Offers shown on products apply to everyone and need no code.</p>

      {loading ? (
        <PageLoader label="Loading coupons" />
      ) : error ? (
        <div role="alert" className="mt-8 rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
          <p className="text-sm text-red-600">{error}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Retry
          </button>
        </div>
      ) : coupons.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-slate-200 bg-white py-20 text-center text-sm text-slate-500">No live coupons right now</p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {coupons.map((coupon) => (
            <article key={coupon.code} className="rounded-2xl border border-slate-200/80 bg-white p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-lg font-bold text-brand">{coupon.code}</p>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  {coupon.type === "flat" ? `₹${coupon.value} off` : `${coupon.value}% off`}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{coupon.description || "Save on your order"}</p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                {coupon.minCartValue > 0 && <span>Min. cart {rupees(coupon.minCartValue)}</span>}
                {coupon.maxDiscount && <span>Cap {rupees(coupon.maxDiscount)}</span>}
                {coupon.expiresAt && <span>Valid till {new Date(coupon.expiresAt).toLocaleDateString("en-IN")}</span>}
              </div>
              <div className="mt-4 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => copy(coupon.code)}
                  className="h-9 rounded-lg border border-brand px-4 text-xs font-semibold text-brand hover:bg-brand/5"
                >
                  {copied === coupon.code ? "Copied" : "Copy code"}
                </button>
                <Link to="/cart" className="text-xs font-semibold text-slate-500 hover:text-brand">Apply in cart →</Link>
              </div>
              {copyError === coupon.code && (
                <p role="status" className="mt-2 text-xs text-red-600">
                  Couldn&apos;t copy. Select the code and copy it yourself.
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
