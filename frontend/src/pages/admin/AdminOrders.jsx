import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import { rupees } from "../../utils/money";
import { statusMeta } from "../../utils/orderStatus";

const PAGE_SIZES = [10, 25, 50];

const STATUSES = ["placed", "packed", "shipped", "delivered", "cancelled", "returned"];

const SORTS = [
  { value: "date_desc", label: "Newest first" },
  { value: "date_asc", label: "Oldest first" },
  { value: "total_desc", label: "Total high to low" },
  { value: "total_asc", label: "Total low to high" },
];

const placedOn = (value) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const Chevron = ({ dir }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={dir === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
  </svg>
);

function Pager({ limit, onLimit, page, totalPages, total, from, to, loading, onPrev, onNext }) {
  return (
    <div className="flex items-center gap-3">
      <select
        value={limit}
        onChange={(e) => onLimit(Number(e.target.value))}
        aria-label="Orders per page"
        className="h-9 min-w-[74px] rounded-lg border border-slate-200 bg-white pl-3 pr-2 text-sm font-medium text-slate-700 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
      >
        {PAGE_SIZES.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>

      <p className="text-sm text-slate-500">
        {total === 0 ? "0" : `${from} – ${to}`} of {total}
      </p>

      <div className="flex items-center gap-1">
        <button
          onClick={onPrev}
          disabled={page <= 1 || loading}
          aria-label="Previous page"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Chevron dir="left" />
        </button>
        <button
          onClick={onNext}
          disabled={page >= totalPages || loading}
          aria-label="Next page"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Chevron dir="right" />
        </button>
      </div>
    </div>
  );
}

export default function AdminOrders() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  // Deep links win on first render: /admin/orders?return=requested.
  const [search, setSearch] = useState(() => params.get("search") || "");
  const [query, setQuery] = useState(() => params.get("search") || "");
  const [status, setStatus] = useState(() => (STATUSES.includes(params.get("status")) ? params.get("status") : ""));
  const [sort, setSort] = useState(() =>
    SORTS.some((option) => option.value === params.get("sort")) ? params.get("sort") : "date_desc",
  );
  const [returns, setReturns] = useState(() => params.get("return") === "requested");
  const [page, setPage] = useState(() => Math.max(Number(params.get("page")) || 1, 1));
  const [limit, setLimit] = useState(() =>
    PAGE_SIZES.includes(Number(params.get("limit"))) ? Number(params.get("limit")) : 10,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const firstSearch = useRef(true);

  useEffect(() => {
    // The first run would reset a page number that came from the URL.
    if (firstSearch.current) {
      firstSearch.current = false;
      return;
    }
    const id = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (query) next.set("search", query);
    if (status) next.set("status", status);
    if (sort !== "date_desc") next.set("sort", sort);
    if (returns) next.set("return", "requested");
    if (page > 1) next.set("page", String(page));
    if (limit !== 10) next.set("limit", String(limit));
    setParams(next, { replace: true });
  }, [query, status, sort, returns, page, limit, setParams]);

  useEffect(() => {
    let alive = true;

    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await adminApi.get("/admin/orders", {
          params: { search: query, status, sort, page, limit, return: returns ? "requested" : "" },
        });
        if (!alive) return;
        setOrders(data.orders);
        setPagination(data.pagination);
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load orders");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [query, status, sort, page, limit, returns]);

  const filtered = Boolean(query || status || sort !== "date_desc" || returns);

  const clearFilters = () => {
    setSearch("");
    setQuery("");
    setStatus("");
    setSort("date_desc");
    setReturns(false);
    setPage(1);
  };

  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);

  const pager = (
    <Pager
      limit={limit}
      onLimit={(value) => {
        setLimit(value);
        setPage(1);
      }}
      page={page}
      totalPages={pagination.totalPages}
      total={pagination.total}
      from={from}
      to={to}
      loading={loading}
      onPrev={() => setPage((p) => Math.max(p - 1, 1))}
      onNext={() => setPage((p) => p + 1)}
    />
  );

  return (
    <AdminShell title="Orders" subtitle="Every order across the store, newest first">
      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 md:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full">
              <svg
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by order ref or customer email"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-10 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
              {search && (
                <button
                  onClick={() => {
                    setSearch("");
                    setQuery("");
                    setPage(1);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="h-11 shrink-0 rounded-xl border border-slate-200 bg-white pl-3 pr-8 text-sm font-medium text-slate-700 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            >
              <option value="">All statuses</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {statusMeta(value).label}
                </option>
              ))}
            </select>

            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label="Sort orders"
              className="h-11 shrink-0 rounded-xl border border-slate-200 bg-white pl-3 pr-8 text-sm font-medium text-slate-700 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            >
              {SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setReturns((value) => !value);
                setPage(1);
              }}
              aria-pressed={returns}
              className={`h-11 shrink-0 rounded-xl border px-4 text-sm font-semibold transition ${
                returns
                  ? "border-brand bg-brand text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Returns queue
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {filtered ? (
              <button
                onClick={clearFilters}
                className="text-sm font-semibold text-brand hover:underline"
              >
                Clear filters
              </button>
            ) : (
              <p className="text-sm text-slate-400">Showing every order</p>
            )}
            {pager}
          </div>
        </div>

        {loading ? (
          <PageLoader label="Loading orders" className="px-4 py-16" />
        ) : orders.length === 0 ? (
          <div className="px-4 py-16 text-center">
            <p className="text-sm text-slate-500">
              {filtered ? "No orders match those filters" : "No orders yet"}
            </p>
            {filtered && (
              <button
                onClick={clearFilters}
                className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.07em] text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Order</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 text-right font-semibold">Total</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const meta = statusMeta(order.status);
                    return (
                      <tr
                        key={order.orderRef}
                        onClick={() => navigate(`/admin/orders/${order.orderRef}`)}
                        className="cursor-pointer border-t border-slate-100 transition-colors hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3 font-mono text-[13px] font-semibold text-slate-900">
                          {order.orderRef}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{placedOn(order.createdAt)}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{order.user.name || "Guest"}</p>
                          {order.user.email && (
                            <p className="text-xs text-slate-500">{order.user.email}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          {rupees(order.total)}
                          {order.amountDue !== order.total && (
                            <p className="text-xs font-medium text-amber-700">
                              Due {rupees(order.amountDue)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${meta.cls}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end">
                            <Link
                              to={`/admin/orders/${order.orderRef}`}
                              onClick={(e) => e.stopPropagation()}
                              className="rounded-lg px-2 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10"
                            >
                              View details
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {orders.map((order) => {
                const meta = statusMeta(order.status);
                return (
                  <Link key={order.orderRef} to={`/admin/orders/${order.orderRef}`} className="block p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[13px] font-semibold text-slate-900">
                          {order.orderRef}
                        </p>
                        <p className="truncate text-sm text-slate-600">
                          {order.user.name || "Guest"}
                          {order.user.email ? ` · ${order.user.email}` : ""}
                        </p>
                        <p className="text-xs text-slate-500">{placedOn(order.createdAt)}</p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${meta.cls}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      {rupees(order.total)}
                      {order.amountDue !== order.total && (
                        <span className="ml-2 text-xs font-medium text-amber-700">
                          Due {rupees(order.amountDue)}
                        </span>
                      )}
                    </p>
                  </Link>
                );
              })}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200/80 px-4 py-3 md:px-5">
          <button
            onClick={() => setPage((p) => Math.max(p - 1, 1))}
            disabled={page <= 1 || loading}
            className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white"
          >
            Previous
          </button>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= pagination.totalPages || loading}
            className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white"
          >
            Next
          </button>
        </div>
      </div>
    </AdminShell>
  );
}
