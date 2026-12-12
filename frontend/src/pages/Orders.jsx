import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import useAuth from "../api/auth";
import { assetUrl } from "../api/axios";
import { listOrders } from "../api/cart";
import { rupees } from "../utils/money";

const STATUS = {
  placed: { label: "Placed", cls: "bg-blue-50 text-blue-700" },
  packed: { label: "Packed", cls: "bg-amber-50 text-amber-700" },
  shipped: { label: "Shipped", cls: "bg-indigo-50 text-indigo-700" },
  delivered: { label: "Delivered", cls: "bg-emerald-50 text-emerald-700" },
  cancelled: { label: "Cancelled", cls: "bg-red-50 text-red-600" },
  returned: { label: "Returned", cls: "bg-slate-100 text-slate-600" },
};

const formatDate = (value) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function Thumbnails({ items }) {
  const thumbs = items.slice(0, 3);
  const extra = items.length - thumbs.length;
  return (
    <div className="flex items-center">
      {thumbs.map((item, index) => (
        <span
          key={`${item.productId}-${index}`}
          className="-ml-2 first:ml-0 grid h-14 w-14 place-items-center overflow-hidden rounded-xl border-2 border-white bg-slate-50 shadow-sm"
        >
          {item.image ? (
            <img src={assetUrl(item.image)} alt={item.name} loading="lazy" className="h-full w-full object-contain" />
          ) : (
            <span className="px-1 text-center text-[10px] text-slate-400">{item.name.slice(0, 12)}</span>
          )}
        </span>
      ))}
      {extra > 0 && (
        <span className="-ml-2 grid h-14 w-14 place-items-center rounded-xl border-2 border-white bg-slate-100 text-sm font-semibold text-slate-600 shadow-sm">
          +{extra}
        </span>
      )}
    </div>
  );
}

export default function Orders() {
  const user = useAuth();
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let alive = true;
    setLoading(true);
    setError("");
    listOrders({ search, page, limit: pagination.limit })
      .then((data) => {
        if (!alive) return;
        setOrders(data.orders);
        setPagination(data.pagination);
      })
      .catch((err) => {
        if (alive) setError(err.response?.data?.message || "Could not load your orders");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [user, search, page, pagination.limit]);

  if (!user) return <Navigate to="/signin?next=/orders" replace />;

  const submit = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(draft.trim());
  };

  const clear = () => {
    setDraft("");
    setPage(1);
    setSearch("");
  };

  const itemCount = (order) => order.items.reduce((sum, item) => sum + item.quantity, 0);
  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="mx-auto w-full max-w-[920px] px-4 py-8 md:px-8 md:py-12">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Your account</p>
      <h1 className="mt-1 text-3xl font-bold text-ink md:text-4xl">Orders</h1>
      <p className="mt-2 text-sm text-slate-500">
        Every order you have placed, newest first. Use the reference to search.
      </p>

      <form onSubmit={submit} className="mt-6 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="order-search" className="sr-only">
          Search by order reference
        </label>
        <input
          id="order-search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Search by order reference, e.g. SV-1797"
          className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm text-ink outline-none placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
        <div className="flex gap-2">
          <button type="submit" className="h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">
            Search
          </button>
          {(search || draft) && (
            <button type="button" onClick={clear} className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-600 hover:bg-slate-50">
              Clear
            </button>
          )}
        </div>
      </form>

      {error && <p className="mt-5 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="mt-10 text-center text-sm text-slate-500">Loading your orders...</p>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <p className="text-lg font-semibold text-ink">{search ? "No orders match that reference" : "No orders yet"}</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">
            {search
              ? "Check the reference, or clear the search to see every order."
              : "When you place an order it shows up here, with its status and invoice."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {search && (
              <button type="button" onClick={clear} className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Clear search
              </button>
            )}
            <Link to="/products" className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
              Continue shopping
            </Link>
          </div>
        </div>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {orders.map((order) => {
              const status = STATUS[order.status] || STATUS.placed;
              return (
                <li key={order.orderRef} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand/30 md:p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                      <Thumbnails items={order.items} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-mono text-sm font-bold text-brand">{order.orderRef}</p>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.cls}`}>{status.label}</span>
                        </div>
                        <p className="mt-1 text-sm text-slate-500">
                          {formatDate(order.createdAt)} · {itemCount(order)} {itemCount(order) === 1 ? "item" : "items"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-3 sm:justify-end sm:border-0 sm:pt-0">
                      <div className="text-right sm:min-w-[110px]">
                        <p className="text-xs text-slate-400">Total</p>
                        <p className="text-base font-bold text-ink">{rupees(order.total)}</p>
                      </div>
                      <Link
                        to={`/orders/${order.orderRef}`}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:border-brand hover:text-brand"
                      >
                        View details
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              Showing {from}–{to} of {pagination.total} {pagination.total === 1 ? "order" : "orders"}
            </p>
            {pagination.totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage(page - 1)}
                  disabled={page <= 1}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-600 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-sm text-slate-500">
                  {pagination.page} / {pagination.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage(page + 1)}
                  disabled={page >= pagination.totalPages}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-600 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
