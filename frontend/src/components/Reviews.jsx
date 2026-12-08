import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";

export default function Reviews({ productId, rating, user }) {
  const [reviews, setReviews] = useState([]);
  const [distribution, setDistribution] = useState({});
  const [form, setForm] = useState({ rating: 5, title: "", body: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const loadReviews = () =>
    api
      .get(`/products/${productId}/reviews`)
      .then(({ data }) => {
        setReviews(data.data.reviews);
        setDistribution(data.data.distribution || {});
      })
      .catch(() => {});

  useEffect(() => {
    let alive = true;
    api
      .get(`/products/${productId}/reviews`)
      .then(({ data }) => {
        if (!alive) return;
        setReviews(data.data.reviews);
        setDistribution(data.data.distribution || {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [productId]);

  const submit = async (event) => {
    event.preventDefault();
    if (form.body.trim().length < 10) {
      setError("Write at least 10 characters");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.post(`/user/reviews/${productId}`, form);
      setForm({ rating: 5, title: "", body: "" });
      setNotice("Thanks, your review is now live.");
      await loadReviews();
    } catch (err) {
      setError(err.response?.data?.message || "Could not submit your review");
    } finally {
      setBusy(false);
    }
  };

  const distTotal = Object.values(distribution).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const distAverage = distTotal
    ? Math.round((Object.entries(distribution).reduce((sum, [star, n]) => sum + Number(star) * (Number(n) || 0), 0) / distTotal) * 10) / 10
    : rating?.average || 0;

  return (
    <section className="mt-14 border-t border-slate-200 pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">Customer reviews</h2>
        <p className="text-sm text-slate-500">
          <span className="text-lg font-bold text-ink">{rating?.average || 0}</span> / 5 · {rating?.count || 0} reviews
        </p>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[300px_1fr]">
        <div className="h-fit space-y-4">
          {distTotal > 0 && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-ink">{distAverage}</span>
                <span className="text-sm text-slate-500">/ 5 · {distTotal} {distTotal === 1 ? "review" : "reviews"}</span>
              </div>
              <div className="mt-4 space-y-1.5">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = distribution[star] || 0;
                  const pct = distTotal ? Math.round((count / distTotal) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="w-6 shrink-0">{star}★</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full bg-amber-500" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="w-10 shrink-0 text-right">{pct}% ({count})</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <form onSubmit={submit} className="rounded-2xl border border-slate-200/80 bg-white p-5">
          <h3 className="text-sm font-bold text-ink">Write a review</h3>
          {!user ? (
            <p className="mt-3 text-sm text-slate-500">
              <Link to={`/signin?next=/products/${productId}`} className="font-semibold text-brand underline">Sign in</Link> to review this product.
            </p>
          ) : (
            <>
              <div className="mt-4 flex gap-1" role="group" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, rating: n }))}
                    aria-label={`${n} stars`}
                    className={`text-2xl ${n <= form.rating ? "text-amber-500" : "text-slate-300"}`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Review title (optional)"
                className="mt-4 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand"
              />
              <textarea
                value={form.body}
                onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                rows={4}
                placeholder="What did you like or dislike?"
                className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand"
              />
              {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
              {notice && <p className="mt-2 text-sm text-emerald-700">{notice}</p>}
              <button type="submit" disabled={busy} className="mt-4 h-10 w-full rounded-lg bg-brand text-sm font-semibold text-white disabled:opacity-60">
                {busy ? "Submitting..." : "Submit review"}
              </button>
            </>
          )}
          </form>
        </div>

        <div className="space-y-4">
          {reviews.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
              No reviews yet. Be the first.
            </p>
          ) : (
            reviews.map((review) => (
              <article key={review._id} className="rounded-2xl border border-slate-200/80 bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                    {review.userName}
                    {review.verifiedBuyer && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Verified Buyer</span>
                    )}
                  </p>
                  <span className="text-amber-500">{"★".repeat(review.rating)}<span className="text-slate-300">{"★".repeat(5 - review.rating)}</span></span>
                </div>
                {review.title && <h4 className="mt-2 text-sm font-semibold text-ink">{review.title}</h4>}
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{review.body}</p>
                <p className="mt-2 text-xs text-slate-400">{new Date(review.createdAt).toLocaleDateString("en-IN")}</p>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
