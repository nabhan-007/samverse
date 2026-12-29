import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getOrderByRef } from "../api/cart";
import { rupees } from "../utils/money";
import PageLoader from "../components/PageLoader";

function SuccessMark() {
  return (
    <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60 md:mx-0">
      <svg
        viewBox="0 0 24 24"
        className="h-10 w-10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="m8 12.4 2.7 2.7L16.2 9.6" />
      </svg>
    </span>
  );
}

export default function OrderSuccess() {
  const { orderRef } = useParams();
  const [order, setOrder] = useState(null);
  const [state, setState] = useState("loading");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    getOrderByRef(orderRef)
      .then((data) => {
        if (!alive) return;
        setOrder(data);
        setState("ready");
      })
      .catch((err) => {
        if (!alive) return;
        const status = err.response?.status;
        setState(status === 401 ? "unauth" : status === 404 ? "missing" : "error");
      });
    return () => {
      alive = false;
    };
  }, [orderRef, reload]);

  if (state === "loading") {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16 text-center">
        <PageLoader label="Loading your order" className="py-2" />
      </div>
    );
  }

  if (state !== "ready") {
    if (state === "error") {
      return (
        <div className="mx-auto w-full max-w-[640px] px-4 py-16">
          <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-ink">Couldn&apos;t load your order</h1>
            <p className="mt-2 text-sm text-slate-500">
              We couldn&apos;t load your order right now. Try again in a moment.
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
              <Link
                to="/products"
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Continue shopping
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-ink">Order not found</h1>
          <p className="mt-2 text-sm text-slate-500">
            {state === "unauth"
              ? "Sign in with the account that placed this order to view it."
              : "We could not find an order with this reference."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {state === "unauth" && (
              <Link
                to={`/signin?next=/order-success/${orderRef}`}
                className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Sign in
              </Link>
            )}
            <Link
              to="/products"
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Continue shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const itemCount = (order.items || []).reduce((s, i) => s + i.quantity, 0);
  const paidOnline = order.paymentMethod === "razorpay";
  const paidWallet = order.paymentMethod === "wallet";
  const paid = paidOnline || paidWallet;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 md:px-8 md:py-14">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm md:p-10">
        <div className="grid gap-8 md:grid-cols-[1.15fr_1fr] md:items-start">
          <div className="text-center md:text-left">
            <SuccessMark />
            <h1 className="mt-5 text-2xl font-bold text-ink md:text-3xl">
              Thank you for your order
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {paidOnline
                ? `Your order is placed. We received ${rupees(order.total)} via Razorpay.`
                : paidWallet
                  ? `Your order is placed. We received ${rupees(order.total)} from your wallet.`
                  : `Your order is placed. Keep ${rupees(order.total)} ready to pay on delivery.`}
            </p>

            {order.address && (
              <p className="mt-4 text-sm text-slate-500">
                Delivering to {order.address.name}
                {order.address.city ? `, ${order.address.city}` : ""}
                {order.address.state ? `, ${order.address.state}` : ""}
                {order.address.pin ? ` ${order.address.pin}` : ""}
              </p>
            )}
          </div>

          <div>
            <div className="space-y-2 rounded-xl bg-slate-50 px-4 py-3 text-left text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Order reference</span>
                <span className="font-mono font-bold text-brand">{order.orderRef}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Items</span>
                <span className="font-medium text-ink">{itemCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment</span>
                <span className="font-medium text-ink">
                  {paidOnline
                    ? "Paid online · Razorpay"
                    : paidWallet
                      ? "Paid from wallet"
                      : "Cash on delivery"}
                </span>
              </div>
              {paidOnline && order.razorpayPaymentId && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Transaction</span>
                  <span className="font-mono text-xs font-medium text-slate-600">
                    {order.razorpayPaymentId}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-ink">
                <span>{paid ? "Paid" : "Pay on delivery"}</span>
                <span>{rupees(order.total)}</span>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3 md:justify-start">
              <Link
                to={`/orders/${order.orderRef}`}
                className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                View order details
              </Link>
              <Link
                to="/products"
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Continue shopping
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
