import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import useAuth from "../api/auth";
import { assetUrl } from "../api/axios";
import { listOrders } from "../api/cart";
import { rupees } from "../utils/money";
import { displayStatus, orderNextAction } from "../utils/orderStatus";
import { downloadInvoice } from "../utils/invoice";
import { formatDate } from "../utils/date";
import PageLoader from "../components/PageLoader";

const FILTERS = [
  { value: "", label: "All orders" },
  { value: "placed", label: "Placed" },
  { value: "shipped", label: "Shipped" },
  { value: "out_for_delivery", label: "Out for delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "returned", label: "Returned" },
];

const BackIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);

function Thumbnails({ items }) {
  const thumbs = items.slice(0, 3);
  const extra = items.length - thumbs.length;
  return (
    <div className="flex items-center">
      {thumbs.map((item, index) => (
        <span
          key={`${item.productId}-${index}`}
          className="-ml-2 first:ml-0 grid h-16 w-16 place-items-center overflow-hidden rounded-xl border-2 border-white bg-slate-50 shadow-sm"
        >
          {item.image ? (
            <img src={assetUrl(item.image)} alt={item.name} loading="lazy" decoding="async" className="h-full w-full object-contain" />
          ) : (
            <span className="px-1 text-center text-[10px] text-slate-400">{item.name.slice(0, 12)}</span>
          )}
        </span>
      ))}
      {extra > 0 && (
        <span className="-ml-2 grid h-16 w-16 place-items-center rounded-xl border-2 border-white bg-slate-100 text-sm font-semibold text-slate-600 shadow-sm">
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
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [invoiceBusy, setInvoiceBusy] = useState("");

  useEffect(() => {
    if (!user) return;
    let alive = true;
    // Every new search, filter or page needs the loading flag; the rule misfires on it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError("");
    listOrders({ search, status, page, limit: pagination.limit })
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
  }, [user, search, status, page, pagination.limit]);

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

  const pickStatus = (value) => {
    setStatus(value);
    setPage(1);
  };

  const invoice = async (orderRef) => {
    setInvoiceBusy(orderRef);
    setError("");
    try {
      await downloadInvoice(orderRef);
    } catch {
      setError("Could not prepare the invoice. Try again.");
    } finally {
      setInvoiceBusy("");
    }
  };

  const itemCount = (order) => order.items.reduce((sum, item) => sum + item.quantity, 0);
  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);
  const activeFilter = FILTERS.find((filter) => filter.value === status)?.label || "All orders";

  return (
    <section className="flex-1 bg-[#f4f7fd] px-4 py-6 md:px-12 md:py-8">
      <div className="mx-auto w-full max-w-[1120px]">
        <nav
          aria-label="Breadcrumb"
          className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500"
        >
          <Link to="/" className="hover:text-brand">Home</Link> ›{" "}
          <Link to="/profile" className="hover:text-brand">My Profile</Link> ›{" "}
          <span className="text-slate-700">My orders</span>
        </nav>

        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">Orders</h1>
            <p className="mt-1 text-sm text-slate-500">
              Every order you have placed, newest first. Filter by status or search the reference.
            </p>
          </div>
          <Link
            to="/profile"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-brand hover:text-brand"
          >
            <BackIcon /> Back to profile
          </Link>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-[122px]">
            <h2 className="px-1 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
              Order status
            </h2>
            <ul className="mt-2 space-y-1">
              {FILTERS.map((filter) => (
                <li key={filter.value}>
                  <button
                    type="button"
                    onClick={() => pickStatus(filter.value)}
                    aria-pressed={status === filter.value}
                    className={`w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                      status === filter.value
                        ? "bg-brand/10 text-brand"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    {filter.label}
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          <div className="min-w-0">
            <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor="order-search" className="sr-only">
                Search by order reference
              </label>
              <input
                id="order-search"
                type="search"
                inputMode="search"
                autoComplete="off"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Search by order reference, e.g. SV-1797"
                className="h-11 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm text-ink outline-none placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
              <div className="flex gap-2">
                <button type="submit" className="h-11 flex-1 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark sm:flex-none">
                  Search
                </button>
                {(search || draft) && (
                  <button type="button" onClick={clear} className="h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-600 hover:bg-slate-50">
                    Clear
                  </button>
                )}
              </div>
            </form>

            {error && (
              <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">
                {error}
              </p>
            )}

            {loading ? (
              <PageLoader label="Loading your orders" className="mt-8" />
            ) : orders.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
                <p className="text-lg font-semibold text-ink">
                  {search ? "No orders match that reference" : `No ${status ? activeFilter.toLowerCase() : ""} orders`}
                </p>
                <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">
                  {search
                    ? "Check the reference, or clear the search to see every order."
                    : "When you place an order it shows up here, with its status and invoice."}
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  {(search || status) && (
                    <button
                      type="button"
                      onClick={() => {
                        clear();
                        pickStatus("");
                      }}
                      className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Show all orders
                    </button>
                  )}
                  <Link to="/products" className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
                    Continue shopping
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <ul className="mt-4 space-y-3">
                  {orders.map((order) => {
                    const state = displayStatus(order);
                    const action = orderNextAction(order);
                    return (
                      <li key={order.orderRef} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand/30 md:p-5">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-center gap-4">
                            <Thumbnails items={order.items} />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-ink">
                                {order.items[0]?.name || "Order"}
                                {order.items.length > 1 && (
                                  <span className="font-normal text-slate-500"> +{order.items.length - 1} more</span>
                                )}
                              </p>
                              <p className="mt-0.5 font-mono text-xs text-slate-500">{order.orderRef}</p>
                              <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${state.cls}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${state.dot}`} />
                                {state.label} on {formatDate(order.statusAt)}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                {itemCount(order)} {itemCount(order) === 1 ? "item" : "items"} · ordered {formatDate(order.createdAt)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-3 sm:justify-end sm:border-0 sm:pt-0">
                            <div className="text-right sm:min-w-[110px]">
                              <p className="text-xs text-slate-400">Total</p>
                              <p className="text-base font-bold text-ink tabular-nums">{rupees(order.amountDue)}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1.5">
                              {action && (
                                <Link
                                  to={action.to}
                                  className="rounded-lg bg-brand px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark"
                                >
                                  {action.label}
                                </Link>
                              )}
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => invoice(order.orderRef)}
                                  disabled={invoiceBusy === order.orderRef}
                                  className="inline-flex min-h-6 min-w-6 items-center justify-center px-1 text-xs font-semibold text-brand hover:underline disabled:text-slate-400"
                                >
                                  {invoiceBusy === order.orderRef ? "Preparing…" : "Invoice"}
                                </button>
                                <Link
                                  to={`/orders/${order.orderRef}`}
                                  className="inline-flex min-h-6 min-w-6 items-center justify-center px-1 text-xs font-semibold text-slate-500 hover:text-brand"
                                >
                                  View details
                                </Link>
                              </div>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm tabular-nums text-slate-500">
                    Showing {from}–{to} of {pagination.total} {pagination.total === 1 ? "order" : "orders"}
                  </p>
                  {pagination.totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPage(page - 1)}
                        disabled={page <= 1}
                        className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-600 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <span className="text-sm tabular-nums text-slate-500">
                        {pagination.page} / {pagination.totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPage(page + 1)}
                        disabled={page >= pagination.totalPages}
                        className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-600 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
