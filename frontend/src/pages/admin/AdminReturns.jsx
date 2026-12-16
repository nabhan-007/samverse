import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import { rupees } from "../../utils/money";
import { formatDate } from "../../utils/date";

const STATE = {
  requested: { label: "Waiting", cls: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Declined", cls: "bg-slate-100 text-slate-600" },
};

const card = "rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

const fetchReturns = () =>
  adminApi
    .get("/admin/orders", { params: { return: "all", limit: 50 } })
    .then(({ data }) => data.orders || []);

export default function AdminReturns() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let alive = true;
    fetchReturns()
      .then((list) => {
        if (alive) setOrders(list);
      })
      .catch((err) => {
        if (alive) setError(err.response?.data?.message || "Could not load return requests");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const review = async (orderRef, index, decision) => {
    setBusy(`${orderRef}-${index}`);
    setError("");
    try {
      await adminApi.post(`/admin/orders/${orderRef}/return`, { itemIndexes: [index], decision });
      setOrders(await fetchReturns());
    } catch (err) {
      setError(err.response?.data?.message || "Could not review this return");
    } finally {
      setBusy("");
    }
  };

  const rows = orders
    .flatMap((order) =>
      order.items
        .map((item, index) => ({ order, item, index }))
        .filter(({ item }) => item.returnStatus !== "none"),
    )
    .sort((a, b) => (a.item.returnStatus === "requested" ? -1 : b.item.returnStatus === "requested" ? 1 : 0));

  const waiting = rows.filter(({ item }) => item.returnStatus === "requested").length;

  return (
    <AdminShell
      title="Returns"
      subtitle={waiting ? `${waiting} waiting for a decision` : "Every return request and its outcome"}
    >
      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}

      {loading ? (
        <PageLoader label="Loading returns" className="py-16" />
      ) : rows.length === 0 ? (
        <div className={`${card} p-10 text-center`}>
          <h2 className="text-lg font-semibold text-slate-900">No return requests yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Requests appear here as soon as a shopper asks to return a delivered item.
          </p>
        </div>
      ) : (
        <div className={`${card} divide-y divide-slate-100`}>
          {rows.map(({ order, item, index }) => {
            const state = STATE[item.returnStatus] || STATE.requested;
            return (
              <div key={`${order.orderRef}-${index}`} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:p-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/admin/orders/${order.orderRef}`}
                      className="font-mono text-xs font-semibold text-brand hover:underline"
                    >
                      {order.orderRef}
                    </Link>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${state.cls}`}>
                      {state.label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {order.user?.name || "Deleted account"} · {order.user?.email || "no email"} · Qty{" "}
                    {item.quantity} · {rupees(item.lineTotal)}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">“{item.returnReason}”</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Requested {formatDate(item.returnRequestedAt || order.createdAt)}
                  </p>
                </div>

                {item.returnStatus === "requested" && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => review(order.orderRef, index, "approve")}
                      disabled={Boolean(busy)}
                      className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark disabled:bg-slate-300"
                    >
                      {busy === `${order.orderRef}-${index}` ? "Saving..." : "Approve"}
                    </button>
                    <button
                      type="button"
                      onClick={() => review(order.orderRef, index, "reject")}
                      disabled={Boolean(busy)}
                      className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
