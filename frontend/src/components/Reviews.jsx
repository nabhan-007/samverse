import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { assetUrl } from "../api/axios";

export default function Reviews({ productId, rating, user }) {
  const navigate = useNavigate();
  const [reviews, setReviews] = useState([]);
  const [distribution, setDistribution] = useState({});
  const [form, setForm] = useState({ rating: 5, title: "", body: "" });
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState("");
  const [helpfulError, setHelpfulError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadReviews = () =>
    api
      .get(`/products/${productId}/reviews`)
      .then(({ data }) => {
        setReviews(data.data.reviews);
        setDistribution(data.data.distribution || {});
        setLoadError("");
      })
      .catch((err) => {
        setLoadError(err.response?.data?.message || "Could not load reviews");
      });

  useEffect(() => {
    let alive = true;
    api
      .get(`/products/${productId}/reviews`)
      .then(({ data }) => {
        if (!alive) return;
        setReviews(data.data.reviews);
        setDistribution(data.data.distribution || {});
        setLoadError("");
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(err.response?.data?.message || "Could not load reviews");
      })
      .finally(() => {
        if (alive) setLoadingList(false);
      });
    return () => {
      alive = false;
    };
  }, [productId, reload]);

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
      const data = new FormData();
      data.append("rating", form.rating);
      data.append("title", form.title);
      data.append("body", form.body);
      photos.forEach((p) => data.append("images", p.file));
      await api.post(`/user/reviews/${productId}`, data);
      photos.forEach((p) => URL.revokeObjectURL(p.url));
      setPhotos([]);
      setForm({ rating: 5, title: "", body: "" });
      setNotice("Thanks, your review is now live.");
      await loadReviews();
    } catch (err) {
      setError(err.response?.data?.message || "Could not submit your review");
    } finally {
      setBusy(false);
    }
  };

  const pickPhotos = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (photos.length + files.length > 3) {
      setError("You can add up to 3 photos");
      return;
    }
    setError("");
    setPhotos((list) => [...list, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };

  const removePhoto = (index) => {
    setPhotos((list) => {
      URL.revokeObjectURL(list[index].url);
      return list.filter((_, i) => i !== index);
    });
  };

  const toggleHelpful = async (review) => {
    if (!user) {
      navigate(`/signin?next=/products/${productId}`);
      return;
    }
    setHelpfulError("");
    try {
      const { data } = await api.post(`/user/reviews/${review._id}/helpful`);
      setReviews((list) =>
        list.map((r) =>
          r._id === review._id
            ? { ...r, helpfulCount: data.data.helpfulCount, helpfulByMe: data.data.helpfulByMe }
            : r,
        ),
      );
    } catch (err) {
      setHelpfulError(
        err.response?.data?.message || "Could not save your vote. Try again.",
      );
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
          {loadingList ? (
            "Loading reviews…"
          ) : loadError ? (
            "Reviews unavailable"
          ) : (
            <>
              <span className="text-lg font-bold text-ink">{distTotal ? distAverage : rating?.average || 0}</span> / 5 · {distTotal || rating?.count || 0} {(distTotal || rating?.count || 0) === 1 ? "review" : "reviews"}
            </>
          )}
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
                    aria-pressed={form.rating === n}
                    className={`grid h-11 w-11 place-items-center text-2xl ${n <= form.rating ? "text-amber-500" : "text-slate-300"}`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Review title (optional)"
                aria-label="Review title (optional)"
                className="mt-4 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand"
              />
              <textarea
                value={form.body}
                onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                rows={4}
                placeholder="What did you like or dislike?"
                aria-label="Your review"
                className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand"
              />
              <div className="mt-3">
                <p className="text-xs font-medium text-slate-500">Photos (optional, up to 3)</p>
                <label className="mt-1.5 flex h-16 cursor-pointer items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-500 transition hover:border-brand hover:text-brand">
                  Add photos
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={pickPhotos} className="hidden" />
                </label>
                {photos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {photos.map((p, index) => (
                      <span key={p.url} className="relative">
                        <img src={p.url} alt="" className="h-14 w-14 rounded-lg border border-slate-200 object-cover" />
                        <button
                          type="button"
                          onClick={() => removePhoto(index)}
                          aria-label="Remove photo"
                          className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-slate-900 text-[10px] text-white"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
              {notice && <p role="status" className="mt-2 text-sm text-emerald-700">{notice}</p>}
              <button type="submit" disabled={busy} className="mt-4 h-10 w-full rounded-lg bg-brand text-sm font-semibold text-white disabled:opacity-60">
                {busy ? "Submitting..." : "Submit review"}
              </button>
            </>
          )}
          </form>
        </div>

        <div className="space-y-4">
          {helpfulError && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
              {helpfulError}
            </p>
          )}
          {loadingList ? null : loadError ? (
            <div role="alert" className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center">
              <p className="text-sm text-red-600">{loadError}</p>
              <button
                type="button"
                onClick={() => setReload((n) => n + 1)}
                className="mt-3 h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Retry
              </button>
            </div>
          ) : reviews.length === 0 ? (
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
                  <span role="img" aria-label={`Rated ${review.rating} out of 5`} className="text-amber-500">{"★".repeat(review.rating)}<span className="text-slate-300">{"★".repeat(5 - review.rating)}</span></span>
                </div>
                {review.title && <h4 className="mt-2 text-sm font-semibold text-ink">{review.title}</h4>}
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{review.body}</p>
                {review.images?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {review.images.map((img) => (
                      <a key={img.publicId} href={assetUrl(img.url)} target="_blank" rel="noreferrer" aria-label={`Review photo by ${review.userName}`} className="rounded-lg border border-slate-200 bg-white p-0.5">
                        <img src={assetUrl(img.url)} alt="" loading="lazy" className="h-16 w-16 rounded-md object-contain" />
                      </a>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-400">{new Date(review.createdAt).toLocaleDateString("en-IN")}</p>
                  {user && String(user._id || user.id) === String(review.user) ? (
                    <span className="text-xs text-slate-400">Helpful{review.helpfulCount ? ` (${review.helpfulCount})` : ""}</span>
                  ) : (
                  <button
                    type="button"
                    onClick={() => toggleHelpful(review)}
                    aria-pressed={!!review.helpfulByMe}
                    className={`min-h-11 rounded-full border px-4 text-xs font-medium transition ${
                      review.helpfulByMe
                        ? "border-brand bg-brand/10 text-brand"
                        : "border-slate-300 text-slate-600 hover:border-brand hover:text-brand"
                    }`}
                  >
                    Helpful{review.helpfulCount ? ` (${review.helpfulCount})` : ""}
                  </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
