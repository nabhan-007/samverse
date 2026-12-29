import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import useAuth from "../api/auth";
import { assetUrl } from "../api/axios";
import { getOrderByRef, cancelOrderItems, requestReturn } from "../api/cart";
import { downloadInvoice as downloadInvoiceFile } from "../utils/invoice";
import { rupees } from "../utils/money";
import { displayStatus, statusMeta } from "../utils/orderStatus";
import { formatDate, formatDateTime } from "../utils/date";
import PageLoader from "../components/PageLoader";

const LADDER = ["placed", "packed", "shipped", "delivered"];

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6";
const eyebrow = "text-xs font-bold uppercase tracking-[0.14em] text-slate-400";

const ITEM_CHIP = {
  cancelled: { label: "Cancelled", cls: "bg-red-50 text-red-600" },
  return_requested: { label: "Return requested", cls: "bg-amber-50 text-amber-700" },
  returned: { label: "Returned", cls: "bg-slate-100 text-slate-600" },
};

const itemChip = (item) =>
  ITEM_CHIP[item.status] ||
  (item.returnStatus === "rejected" ? { label: "Return declined", cls: "bg-slate-100 text-slate-600" } : null);

function Timeline({ order }) {
  const history = order.statusHistory || [];
  const stamp = (status) => history.find((entry) => entry.status === status)?.at;
  const closed = order.status === "cancelled" || order.status === "returned";

  let steps = LADDER.map((status) => ({
    status,
    at: status === "placed" ? stamp("placed") || order.createdAt : stamp(status),
  }));
  if (closed) {
    const reached = steps.reduce((last, step, index) => (step.at ? index : last), 0);
    steps = steps.slice(0, reached + 1);
    steps.push({ status: order.status, at: stamp(order.status) || order.createdAt });
  }

  return (
    <ol className="mt-4">
      {steps.map((step, index) => {
        const meta = statusMeta(step.status);
        const done = Boolean(step.at);
        return (
          <li key={`${step.status}-${index}`} className="relative flex gap-3 pb-5 last:pb-0">
            {index < steps.length - 1 && (
              <span className="absolute left-[7px] top-4 h-full w-px bg-slate-200" aria-hidden="true" />
            )}
            <span
              className={`relative z-10 mt-1.5 h-4 w-4 shrink-0 rounded-full border-2 ${
                done ? `${meta.dot} border-transparent` : "border-slate-300 bg-white"
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${done ? "text-ink" : "text-slate-400"}`}>
                {meta.label}
                {step.status === order.status && done && (
                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">Current</span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">{done ? formatDateTime(step.at) : "Not yet"}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function OrderDetail() {
  const user = useAuth();
  const { orderRef } = useParams();
  const [order, setOrder] = useState(null);
  const [state, setState] = useState("loading");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [reason, setReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnError, setReturnError] = useState("");
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceError, setInvoiceError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    getOrderByRef(orderRef)
      .then((data) => {
        if (!alive) return;
        setOrder(data);
        setState("ready");
      })
      .catch((err) => {
        if (!alive) return;
        setState(err.response?.status === 404 ? "missing" : "error");
      });
    return () => {
      alive = false;
    };
  }, [user, orderRef, reload]);

  if (!user) return <Navigate to={`/signin?next=/orders/${orderRef}`} replace />;

  if (state === "loading") {
    return (
      <div className="mx-auto w-full max-w-[1000px] px-4 py-16 text-center md:px-8">
        <PageLoader label="Loading your order" className="py-2" />
      </div>
    );
  }

  if (state !== "ready") {
    if (state === "error") {
      return (
        <div className="mx-auto w-full max-w-[640px] px-4 py-16">
          <div role="alert" className={`${card} text-center`}>
            <h1 className="text-2xl font-bold text-ink">Couldn&apos;t load this order</h1>
            <p className="mt-2 text-sm text-slate-500">
              We couldn&apos;t load this order right now. Try again in a moment.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setState("loading");
                  setReload((n) => n + 1);
                }}
                className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Retry
              </button>
              <Link to="/orders" className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                My orders
              </Link>
              <Link to="/products" className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Continue shopping
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16">
        <div className={`${card} text-center`}>
          <h1 className="text-2xl font-bold text-ink">Order not found</h1>
          <p className="mt-2 text-sm text-slate-500">
            This order does not exist, or it belongs to another account.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/orders" className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
              My orders
            </Link>
            <Link to="/products" className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Continue shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const status = displayStatus(order);
  const totalItems = order.items.reduce((sum, item) => (item.status === "cancelled" ? sum : sum + item.quantity), 0);
  const canCancel = ["placed", "packed"].includes(order.status);
  const canReturn = order.status === "delivered";
  const activeIndexes = order.items.map((item, index) => (item.status === "active" ? index : -1)).filter((index) => index >= 0);

  const openCancel = (indexes, label, all = false) => {
    setCancelTarget({ indexes, label, all });
    setReturnTarget(null);
    setReason("");
    setCancelError("");
    setNotice("");
  };

  const openReturn = (index, label) => {
    setReturnTarget({ index, label });
    setCancelTarget(null);
    setReturnReason("");
    setReturnError("");
    setNotice("");
  };

  const submitReturn = async () => {
    if (returnReason.trim().length < 10) {
      setReturnError("Add at least 10 characters so the team can review it.");
      return;
    }
    setReturnBusy(true);
    setReturnError("");
    try {
      const updated = await requestReturn(order.orderRef, [returnTarget.index], returnReason);
      setOrder(updated);
      setNotice("Return requested. Our team reviews it and gets back to you.");
      setReturnTarget(null);
      setReturnReason("");
    } catch (err) {
      setReturnError(err.response?.data?.message || "Could not request a return. Try again.");
    } finally {
      setReturnBusy(false);
    }
  };

  const submitCancel = async () => {
    setCancelBusy(true);
    setCancelError("");
    try {
      const updated = await cancelOrderItems(order.orderRef, cancelTarget.indexes, reason);
      setOrder(updated);
      setNotice(
        updated.status === "cancelled"
          ? updated.paymentMethod === "razorpay" || updated.paymentMethod === "wallet"
            ? updated.refundedAmount > 0
              ? "Order cancelled. The amount was refunded to your wallet."
              : "Order cancelled. Your payment will be refunded to your wallet."
            : "Order cancelled. The full amount is no longer due."
          : updated.refundedAmount > 0
            ? "Item cancelled. The amount was refunded to your wallet."
            : "Item cancelled. Stock is back on sale.",
      );
      setCancelTarget(null);
      setReason("");
    } catch (err) {
      setCancelError(err.response?.data?.message || "Could not cancel. Try again.");
    } finally {
      setCancelBusy(false);
    }
  };

  const downloadInvoice = async () => {
    setInvoiceBusy(true);
    setInvoiceError("");
    try {
      await downloadInvoiceFile(order.orderRef);
    } catch {
      setInvoiceError("Could not prepare the invoice. Try again.");
    } finally {
      setInvoiceBusy(false);
    }
  };

  const paidOnline = order.paymentMethod === "razorpay";
  const paidWallet = order.paymentMethod === "wallet";
  const paid = paidOnline || paidWallet;
  const refunded = order.refundedAmount || 0;
  const fullRefunded =
    order.paymentStatus === "refunded" || (order.total > 0 && refunded >= order.total);
  const paymentNote = paid
    ? fullRefunded
      ? {
          title: "Refunded to wallet",
          body: `${rupees(refunded || order.total)} has been returned to your wallet.`,
        }
      : order.status === "cancelled"
        ? {
            title: "Order cancelled",
            body: "Your payment will be refunded to your wallet.",
          }
        : order.status === "returned"
          ? {
              title: "Order returned",
              body: "Your payment will be refunded to your wallet after the return is inspected.",
            }
          : {
              title: paidWallet ? "Paid from wallet" : "Paid online",
              body: `${rupees(order.total)} was ${
                paidWallet ? "paid from your wallet" : "paid via Razorpay"
              } when you placed this order.${
                refunded > 0 ? ` ${rupees(refunded)} has been refunded to your wallet.` : ""
              }`,
            }
    : order.status === "cancelled"
      ? { title: "Order cancelled", body: "No payment was taken for this order." }
      : order.status === "returned"
        ? { title: "Order returned", body: "Support arranges the refund after the return is inspected." }
        : order.status === "delivered"
          ? {
              title: "Paid on delivery",
              body: `${rupees(order.amountDue)} was collected in cash or UPI when this order arrived.`,
            }
          : {
              title: "Cash on delivery",
              body: `Pay ${rupees(order.amountDue)} when the order arrives. Cash or UPI at your door.`,
            };

  return (
    <div className="mx-auto w-full max-w-[1000px] px-4 py-8 md:px-8 md:py-12">
      <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand">
        <span aria-hidden="true">←</span> All orders
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
            Order placed {formatDate(order.createdAt)}
          </p>
          <h1 className="mt-1 break-all font-mono text-xl font-bold text-ink md:text-2xl">{order.orderRef}</h1>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${status.cls}`}>{status.label}</span>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <section className={card} aria-labelledby="status-heading">
            <h2 id="status-heading" className={eyebrow}>
              Status
            </h2>
            <Timeline order={order} />
          </section>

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
                const cancelled = item.status === "cancelled";
                const chip = itemChip(item);
                return (
                  <li key={`${item.productId}-${item.variantId || ""}-${index}`} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                    <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-50">
                      {item.image ? (
                        <img src={assetUrl(item.image)} alt={item.name} loading="lazy" decoding="async" className={`h-full w-full object-contain ${cancelled ? "opacity-50" : ""}`} />
                      ) : (
                        <span className="px-1 text-center text-[10px] text-slate-400">{item.name.slice(0, 14)}</span>
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      {item.productId ? (
                        <Link to={`/products/${item.productId}`} className={`text-sm font-semibold hover:text-brand ${cancelled ? "text-slate-400 line-through" : "text-ink"}`}>
                          {item.name}
                        </Link>
                      ) : (
                        <p className={`text-sm font-semibold ${cancelled ? "text-slate-400 line-through" : "text-ink"}`}>{item.name}</p>
                      )}
                      {item.variantLabel && <p className="mt-0.5 text-xs text-slate-500">{item.variantLabel}</p>}
                      <p className="mt-1 text-xs tabular-nums text-slate-500">
                        Qty {item.quantity} × {rupees(item.price)}
                      </p>
                      {chip && (
                        <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${chip.cls}`}>{chip.label}</span>
                      )}
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-semibold tabular-nums ${cancelled ? "text-slate-400 line-through" : "text-ink"}`}>{rupees(item.lineTotal)}</p>
                      {canCancel && item.status === "active" && (
                        <button
                          type="button"
                          onClick={() => openCancel([index], `Cancel ${item.name}?`)}
                          className="mt-1 inline-flex min-h-6 min-w-6 items-center justify-center px-1 text-xs font-semibold text-red-600 hover:underline"
                        >
                          Cancel item
                        </button>
                      )}
                      {canReturn && item.status === "active" && item.returnStatus !== "rejected" && (
                        <button
                          type="button"
                          onClick={() => openReturn(index, `Return ${item.name}?`)}
                          className="mt-1 inline-flex min-h-6 min-w-6 items-center justify-center px-1 text-xs font-semibold text-brand hover:underline"
                        >
                          Return item
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">{notice}</p>}

            {canCancel && activeIndexes.length > 0 && !cancelTarget && (
              <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => openCancel(activeIndexes, "Cancel the whole order?", true)}
                  className="inline-flex min-h-6 min-w-6 items-center justify-center px-1 text-xs font-semibold text-red-600 hover:underline"
                >
                  Cancel entire order
                </button>
              </div>
            )}

            {cancelTarget && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50/60 p-4">
                <p className="text-sm font-semibold text-ink">{cancelTarget.label}</p>
                <p className="mt-1 text-xs text-slate-600">
                  {cancelTarget.all
                    ? "Every remaining item goes back on sale and the order closes. This cannot be undone."
                    : "The item goes back on sale and is removed from the amount due. This cannot be undone."}
                </p>
                <label htmlFor="cancel-reason" className="mt-3 block text-xs font-semibold text-slate-600">
                  Reason (optional)
                </label>
                <input
                  id="cancel-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  autoComplete="off"
                  maxLength={200}
                  placeholder="Why are you cancelling?"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
                {cancelError && <p className="mt-2 text-xs font-medium text-red-600">{cancelError}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={submitCancel}
                    disabled={cancelBusy}
                    className="h-10 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:bg-slate-300"
                  >
                    {cancelBusy ? "Cancelling..." : "Confirm cancel"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCancelTarget(null);
                      setReason("");
                      setCancelError("");
                    }}
                    disabled={cancelBusy}
                    className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-white"
                  >
                    Keep it
                  </button>
                </div>
              </div>
            )}
            {returnTarget && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                <p className="text-sm font-semibold text-ink">{returnTarget.label}</p>
                <p className="mt-1 text-xs text-slate-600">
                  Tell us what went wrong. The team reviews the request, then confirms the pickup.
                </p>
                <label htmlFor="return-reason" className="mt-3 block text-xs font-semibold text-slate-600">
                  Reason
                </label>
                <textarea
                  id="return-reason"
                  value={returnReason}
                  onChange={(event) => setReturnReason(event.target.value)}
                  autoComplete="off"
                  rows={3}
                  maxLength={500}
                  placeholder="What is wrong with the item?"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {returnReason.trim().length < 10
                    ? `${10 - returnReason.trim().length} more characters needed`
                    : "Ready to send"}
                </p>
                {returnError && <p className="mt-2 text-xs font-medium text-red-600">{returnError}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={submitReturn}
                    disabled={returnBusy}
                    className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:bg-slate-300"
                  >
                    {returnBusy ? "Sending..." : "Request return"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReturnTarget(null);
                      setReturnReason("");
                      setReturnError("");
                    }}
                    disabled={returnBusy}
                    className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-white"
                  >
                    Keep it
                  </button>
                </div>
              </div>
            )}
          </section>

          {order.address && (
            <section className={card} aria-labelledby="address-heading">
              <h2 id="address-heading" className={eyebrow}>
                Delivering to
              </h2>
              <p className="mt-3 text-sm font-semibold text-ink">{order.address.name}</p>
              {order.address.address && (
                <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{order.address.address}</p>
              )}
              <p className="mt-0.5 text-sm leading-relaxed text-slate-600">
                {order.address.city}
                {order.address.state ? `, ${order.address.state}` : ""}
                {order.address.pin ? ` ${order.address.pin}` : ""}
              </p>
              {order.address.phone && (
                <p className="mt-0.5 text-sm text-slate-600">{order.address.phone}</p>
              )}
            </section>
          )}
        </div>

        <div className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <section className={card} aria-labelledby="payment-heading">
            <h2 id="payment-heading" className={eyebrow}>
              Payment
            </h2>

            <dl className="mt-4 space-y-2 text-sm tabular-nums">
              <div className="flex justify-between">
                <dt className="text-slate-500">Subtotal</dt>
                <dd className="text-ink">{rupees(order.subtotal)}</dd>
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
              {!order.discounts?.length && order.totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Discount</dt>
                  <dd>−{rupees(order.totalDiscount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-500">Delivery</dt>
                <dd className="font-medium text-emerald-700">Free</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Taxes</dt>
                <dd className="text-slate-500">Included</dd>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-ink">
                <dt>
                  {paid || order.status === "delivered" ? "Order total" : "Total due"}
                </dt>
                <dd>{rupees(paid ? order.total : order.amountDue)}</dd>
              </div>
            </dl>

            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-sm font-semibold text-ink">{paymentNote.title}</p>
              <p className="mt-0.5 text-sm text-slate-600">{paymentNote.body}</p>
              {paidOnline && order.razorpayPaymentId && (
                <p className="mt-1 break-all font-mono text-[11px] text-slate-400">
                  {order.razorpayPaymentId}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={downloadInvoice}
              disabled={invoiceBusy}
              className="mt-3 h-10 w-full rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
            >
              {invoiceBusy ? "Preparing invoice..." : "Download invoice"}
            </button>
            {invoiceError && <p className="mt-2 text-xs font-medium text-red-600">{invoiceError}</p>}
          </section>

          <section className={`${card} bg-slate-50`}>
            <p className="text-sm font-semibold text-ink">Need help with this order?</p>
            <p className="mt-1 text-sm text-slate-600">Our team answers on WhatsApp and email, typically within a day.</p>
            <Link to="/support" className="mt-3 inline-flex min-h-6 items-center px-1 text-sm font-semibold text-brand hover:underline">
              Contact support
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
