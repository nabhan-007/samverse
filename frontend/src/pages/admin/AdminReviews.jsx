import { useEffect, useState } from "react";
import adminApi from "../../api/admin";
import { assetUrl } from "../../api/axios";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";

const STATUSES = ["approved", "rejected", "all"];
const joined = (value) =>
  new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export default function AdminReviews() {
  const [reviews, setReviews] = useState([]);
  const [status, setStatus] = useState("approved");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await adminApi.get("/admin/reviews", {
          params: { status, page, limit: 10, search: query },
        });
        if (!alive) return;
        const nextReviews = data.data.reviews;
        const { pagination } = data.data;
        const lastPage = Math.max(1, pagination.totalPages);
        if (nextReviews.length === 0 && page > lastPage) {
          setPage(lastPage);
          return;
        }
        setReviews(nextReviews);
        setTotalPages(pagination.totalPages);
        setTotal(pagination.total);
        setLoading(false);
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load reviews");
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [status, page, query, refresh]);

  const moderate = async (id, action) => {
    setBusy(id + action);
    setNotice("");
    try {
      await adminApi.patch(`/admin/reviews/${id}/${action}`);
      setNotice(`Review ${action === "approve" ? "approved" : "rejected"}`);
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(err.response?.data?.message || "Could not update the review");
    } finally {
      setBusy("");
    }
  };

  return (
    <AdminShell title="Reviews" subtitle="New reviews publish instantly. Reject below-par or abusive ones here.">
      {(notice || error) && (
        <p className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`}>
          {error || notice}
        </p>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 p-4 md:p-5">
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((value) => (
              <button
                key={value}
                onClick={() => { setStatus(value); setPage(1); }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${status === value ? "bg-brand text-white" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search reviews, shoppers or products" aria-label="Search reviews" className="h-9 w-64 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand" />
            <p className="text-sm text-slate-500">{total} reviews</p>
          </div>
        </div>

        {loading ? (
          <PageLoader label="Loading reviews" className="px-4 py-16" />
        ) : reviews.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500">No {status === "all" ? "" : status} reviews</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {reviews.map((review) => (
              <div key={review._id} className="p-4 md:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {review.title || "Untitled review"}
                      <span className="ml-2 text-amber-500">{"★".repeat(review.rating)}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {review.userName} on {review.productName} · {joined(review.createdAt)}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize ${review.status === "approved" ? "bg-emerald-50 text-emerald-700" : review.status === "rejected" ? "bg-red-50 text-[#c1121f]" : "bg-amber-50 text-amber-700"}`}>
                    {review.status}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{review.body}</p>
                {review.images?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {review.images.map((image) => (
                      <a
                        key={image.publicId || image.url}
                        href={assetUrl(image.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-slate-200 bg-white p-0.5"
                      >
                        <img
                          src={assetUrl(image.url)}
                          alt=""
                          loading="lazy"
                          className="h-14 w-14 rounded-md object-cover"
                        />
                      </a>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex gap-2">
                  {review.status !== "approved" && (
                    <button
                      onClick={() => moderate(review._id, "approve")}
                      disabled={Boolean(busy)}
                      className="h-8 rounded-lg border border-emerald-300 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                    >
                      {busy === review._id + "approve" ? "Working..." : "Approve"}
                    </button>
                  )}
                  {review.status !== "rejected" && (
                    <button
                      onClick={() => moderate(review._id, "reject")}
                      disabled={Boolean(busy)}
                      className="h-8 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-red-400 hover:text-red-700 disabled:opacity-50"
                    >
                      {busy === review._id + "reject" ? "Working..." : "Reject"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200/80 px-4 py-3 md:px-5">
          <button onClick={() => setPage((p) => Math.max(p - 1, 1))} disabled={page <= 1} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40">Previous</button>
          <span className="self-center text-sm text-slate-500">Page {page} of {Math.max(1, totalPages)}</span>
          <button onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40">Next</button>
        </div>
      </div>
    </AdminShell>
  );
}
