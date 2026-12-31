import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { assetUrl } from "../../api/axios";
import { rupees } from "../../utils/money";
import { displayStatus, statusMeta } from "../../utils/orderStatus";
import { formatDate, formatDateTime } from "../../utils/date";

const card = "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-6";
const eyebrow = "text-xs font-bold uppercase tracking-[0.14em] text-slate-400";

const NEXT_STEP = {
  placed: { status: "shipped", label: "Mark shipped" },
  shipped: { status: "out_for_delivery", label: "Mark out for delivery" },
  out_for_delivery: { status: "delivered", label: "Mark delivered" },
};

const PREV_STEP = {
  shipped: "placed",
  out_for_delivery: "shipped",
  delivered: "out_for_delivery",
};

const CANCELLABLE = ["placed"];

const itemChip = (item) => {
  if (item.status === "cancelled") return { label: "Cancelled", cls: "bg-red-50 text-red-600" };
  if (item.status === "returned") return { label: "Returned", cls: "bg-slate-100 text-slate-600" };
  if (item.status === "return_requested") return { label: "Return requested", cls: "bg-amber-50 text-amber-700" };
  if (item.returnStatus === "rejected") return { label: "Return declined", cls: "bg-slate-100 text-slate-600" };
  return null;
};

export default function AdminOrderDetail() {
  const { orderRef } = useParams();
  const [order, setOrder] = useState(null);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmBack, setConfirmBack] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const { data } = await adminApi.get(`/admin/orders/${orderRef}`);
        if (!alive) return;
        setOrder(data.data);
        setState("ready");
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load this order");
        setState("error");
      }
    })();

    return () => {
      alive = false;
    };
  }, [orderRef]);

  const moveTo = async (status, reason = "") => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await adminApi.patch(`/admin/orders/${orderRef}/status`, { status, reason });
      setOrder(data.data);
      setNotice(`Order moved to ${statusMeta(status).label}`);
      setConfirmCancel(false);
      setConfirmBack("");
      setCancelReason("");
    } catch (err) {
      setError(err.response?.data?.message || "Could not update the order");
      setConfirmCancel(false);
      setConfirmBack("");
    } finally {
      setBusy(false);
    }
  };

  const reviewReturn = async (index, decision) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await adminApi.post(`/admin/orders/${orderRef}/return`, {
        itemIndexes: [index],
        decision,
      });
      setOrder(data.data);
      setNotice(
        decision === "approve" ? "Return approved. Stock is back on sale." : "Return declined.",
      );
    } catch (err) {
      setError(err.response?.data?.message || "Could not review this return");
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading") {
    return (
      <AdminShell title="Order" subtitle={orderRef}>
        <PageLoader label="Loading order" className="px-4 py-16" />
      </AdminShell>
    );
  }

  if (state === "error") {
    return (
      <AdminShell title="Order" subtitle={orderRef}>
        <div className={`${card} text-center`}>
          <h2 className="text-lg font-semibold text-slate-900">Order not found</h2>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
          <Link
            to="/admin/orders"
            className="mt-5 inline-block rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Back to orders
          </Link>
        </div>
      </AdminShell>
    );
  }

  const meta = displayStatus(order);
  const hasReturn = order.items.some(
    (item) =>
      item.status === "return_requested" ||
      item.status === "returned" ||
      item.returnStatus === "requested" ||
      item.returnStatus === "approved",
  );
  const next = NEXT_STEP[order.status];
  const prev = hasReturn ? null : PREV_STEP[order.status];
  const canCancel = !hasReturn && CANCELLABLE.includes(order.status);
  const pendingReturns = order.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.status === "return_requested");
  const paidOnline = order.paymentMethod === "razorpay";
  const paidWallet = order.paymentMethod === "wallet";
  const paid = paidOnline || paidWallet;
  const refunded = order.refundedAmount || 0;
  const fullRefunded =
    order.paymentStatus === "refunded" || (order.total > 0 && refunded >= order.total);
  const paidLabel = paidWallet ? "paid from wallet" : "paid via Razorpay";
  const paymentNote = paid
    ? fullRefunded
      ? {
          title: "Refunded to wallet",
          body: `${rupees(refunded || order.total)} was refunded to the customer's wallet.`,
        }
      : order.status === "cancelled"
        ? {
            title: "Order cancelled",
            body: order.cancelReason
              ? `Paid; refund needed. Reason: ${order.cancelReason}`
              : "Paid; refund needed.",
          }
        : order.status === "returned"
          ? {
              title: "Order returned",
              body: "Paid; refund to wallet after the return is inspected.",
            }
          : {
              title: paidWallet ? "Paid from wallet" : "Paid online",
              body: `${rupees(order.total)} was ${paidLabel} when the order was placed.${
                refunded > 0 ? ` ${rupees(refunded)} refunded to wallet.` : ""
              }`,
            }
    : order.status === "cancelled"
      ? {
          title: "Order cancelled",
          body: order.cancelReason
            ? `No payment was taken. Reason: ${order.cancelReason}`
            : "No payment was taken for this order.",
        }
      : order.status === "returned"
        ? { title: "Order returned", body: "Arrange the refund after the return is inspected." }
        : order.status === "delivered"
          ? {
              title: "Paid on delivery",
              body: `${rupees(order.amountDue)} was collected in cash or UPI when this order arrived.`,
            }
          : {
              title: "Cash on delivery",
              body: `Collect ${rupees(order.amountDue)} at the door, cash or UPI.`,
            };
  const totalItems = order.items.reduce(
    (sum, item) => (item.status === "cancelled" ? sum : sum + item.quantity),
    0,
  );

  return (
    <AdminShell title={order.orderRef} subtitle={`Placed ${formatDate(order.createdAt)}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to="/admin/orders" className="text-sm font-medium text-slate-500 hover:text-brand">
          ← All orders
        </Link>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${meta.cls}`}>{meta.label}</span>
      </div>

      {(error || notice) && (
        <div
          className={`mb-4 flex items-start justify-between gap-3 rounded-lg px-4 py-2.5 text-sm ${
            error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          <p>{error || notice}</p>
          {notice && (
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss message"
              className="shrink-0 text-emerald-700/60 hover:text-emerald-800"
            >
              ✕
            </button>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <section className={card} aria-labelledby="actions-heading">
            <h2 id="actions-heading" className={eyebrow}>
              Next step
            </h2>

            {next || canCancel || prev ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {next && (
                  <button
                    onClick={() => moveTo(next.status)}
                    disabled={busy}
                    className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:bg-slate-300"
                  >
                    {busy ? "Saving..." : next.label}
                  </button>
                )}
                {prev && (
                  <button
                    onClick={() => setConfirmBack(prev)}
                    disabled={busy}
                    className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Step back to {statusMeta(prev).label}
                  </button>
                )}
                {canCancel && (
                  <button
                    onClick={() => setConfirmCancel(true)}
                    disabled={busy}
                    className="h-10 rounded-lg border border-red-300 px-4 text-sm font-semibold text-[#c1121f] hover:bg-red-50 disabled:opacity-50"
                  >
                    Cancel order
                  </button>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                {order.status === "delivered"
                  ? "Delivered. Return requests appear below for review."
                  : order.status === "returned"
                    ? "Closed. The return was approved and stock is back on sale."
                    : "No further status changes for this order."}
              </p>
            )}

            <ol className="mt-5 border-t border-slate-100 pt-4">
              {order.statusHistory.map((entry, index) => {
                const step = statusMeta(entry.status);
                return (
                  <li key={`${entry.status}-${index}`} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="flex items-center gap-2 text-sm text-slate-700">
                      <span className={`h-2 w-2 rounded-full ${step.dot}`} aria-hidden="true" />
                      {step.label}
                    </span>
                    <span className="text-xs text-slate-400">
                      {formatDateTime(entry.at)}
                      {entry.by ? " · staff" : ""}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>

          {pendingReturns.length > 0 && (
            <section
              className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-6"
              aria-labelledby="returns-heading"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="returns-heading" className={eyebrow}>
                  Return requests
                </h2>
                <p className="text-xs font-semibold text-amber-700">
                  {pendingReturns.length} waiting
                </p>
              </div>
              <ul className="mt-4 divide-y divide-amber-200/70">
                {pendingReturns.map(({ item, index }) => (
                  <li
                    key={`${item.productId}-${index}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-600">
                        Qty {item.quantity} · {rupees(item.lineTotal)}
                      </p>
                      <p className="mt-1 text-xs text-amber-800">“{item.returnReason}”</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => reviewReturn(index, "approve")}
                        disabled={busy}
                        className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark disabled:bg-slate-300"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => reviewReturn(index, "reject")}
                        disabled={busy}
                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={card} aria-labelledby="items-heading">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="items-heading" className={eyebrow}>
                Items
              </h2>
              <p className="text-xs text-slate-400">
                {totalItems} {totalItems === 1 ? "item" : "items"}
              </p>
            </div>
            <ul className="mt-4 divide-y divide-slate-100">
              {order.items.map((item, index) => {
                const chip = itemChip(item);
                return (
                  <li key={`${item.productId}-${index}`} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                    <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-50">
                      {item.image ? (
                        <img
                          src={assetUrl(item.image)}
                          alt={item.name}
                          loading="lazy"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="px-1 text-center text-[10px] text-slate-400">No image</span>
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                      {item.variantLabel && <p className="text-xs text-slate-500">{item.variantLabel}</p>}
                      <p className="mt-1 text-xs text-slate-500">
                        Qty {item.quantity} × {rupees(item.price)}
                      </p>
                      {chip && (
                        <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${chip.cls}`}>
                          {chip.label}
                        </span>
                      )}
                      {item.returnReason && (
                        <p className="mt-1 text-xs text-slate-500">“{item.returnReason}”</p>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{rupees(item.lineTotal)}</p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={card} aria-labelledby="customer-heading">
            <h2 id="customer-heading" className={eyebrow}>
              Customer
            </h2>
            <p className="mt-3 text-sm font-semibold text-slate-900">{order.user.name || "Guest"}</p>
            <p className="text-sm text-slate-600">{order.user.email || "No email on record"}</p>
            {order.user.phone && <p className="text-sm text-slate-600">{order.user.phone}</p>}

            <h3 className={`${eyebrow} mt-5`}>Delivering to</h3>
            <p className="mt-2 text-sm font-semibold text-slate-900">{order.address?.name || "—"}</p>
            {order.address?.address && (
              <p className="text-sm text-slate-600">{order.address.address}</p>
            )}
            <p className="text-sm text-slate-600">
              {[order.address?.city, order.address?.state, order.address?.pin].filter(Boolean).join(", ") ||
                "Address not recorded"}
            </p>
            {order.address?.phone && <p className="text-sm text-slate-600">{order.address.phone}</p>}
          </section>
        </div>

        <div className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <section className={card} aria-labelledby="payment-heading">
            <h2 id="payment-heading" className={eyebrow}>
              Payment
            </h2>

            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Subtotal</dt>
                <dd className="text-slate-900">{rupees(order.subtotal)}</dd>
              </div>
              {order.subtotal > order.activeSubtotal && (
                <div className="flex justify-between text-red-600">
                  <dt>Cancelled items</dt>
                  <dd>−{rupees(order.subtotal - order.activeSubtotal)}</dd>
                </div>
              )}
              {order.discounts?.map((discount) => (
                <div key={discount.code} className="flex justify-between text-emerald-700">
                  <dt>Coupon {discount.code}</dt>
                  <dd>−{rupees(discount.discount)}</dd>
                </div>
              ))}
              <div className="flex justify-between">
                <dt className="text-slate-500">Delivery</dt>
                <dd className="font-medium text-emerald-700">Free</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Taxes</dt>
                <dd className="text-slate-500">Included</dd>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                <dt>Total</dt>
                <dd>{rupees(order.total)}</dd>
              </div>
              {order.amountDue !== order.total && (
                <div className="flex justify-between text-sm font-semibold text-slate-700">
                  <dt>Amount due</dt>
                  <dd>{rupees(order.amountDue)}</dd>
                </div>
              )}
            </dl>

            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-sm font-semibold text-slate-900">{paymentNote.title}</p>
              <p className="mt-0.5 text-sm text-slate-600">{paymentNote.body}</p>
              {paidOnline && order.razorpayPaymentId && (
                <p className="mt-1 break-all font-mono text-[11px] text-slate-400">
                  {order.razorpayPaymentId}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>

      {confirmBack && (
        <ConfirmDialog
          title={`Move back to ${statusMeta(confirmBack).label}?`}
          message="The order returns one step and the timeline keeps both changes."
          confirmLabel={`Move to ${statusMeta(confirmBack).label}`}
          busy={busy}
          onConfirm={() => moveTo(confirmBack)}
          onClose={() => setConfirmBack("")}
        />
      )}

      {confirmCancel && (
        <ConfirmDialog
          danger
          title="Cancel this order?"
          message="Every item goes back on sale and the order closes. This cannot be undone."
          confirmLabel="Cancel order"
          busy={busy}
          confirmDisabled={!cancelReason.trim()}
          onConfirm={() => moveTo("cancelled", cancelReason)}
          onClose={() => {
            setConfirmCancel(false);
            setCancelReason("");
          }}
        >
          <label htmlFor="cancel-reason" className="text-sm font-medium text-slate-700">
            Reason for cancelling
          </label>
          <textarea
            id="cancel-reason"
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Shown on the order record, e.g. customer asked by phone"
            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
        </ConfirmDialog>
      )}
    </AdminShell>
  );
}
