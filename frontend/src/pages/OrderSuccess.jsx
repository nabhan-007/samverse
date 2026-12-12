import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getOrderByRef } from "../api/cart";
import { rupees } from "../utils/money";
import PageLoader from "../components/PageLoader";

function DeliveryArt() {
  return (
    <svg
      viewBox="0 0 160 96"
      className="mx-auto h-24 w-40 text-brand"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 28h64v40H8z" />
      <path d="M72 40h24l16 16v12H72z" />
      <path d="M24 28v40M56 28v40M8 48h64" />
      <circle cx="28" cy="78" r="8" fill="white" />
      <circle cx="92" cy="78" r="8" fill="white" />
      <path d="M124 52l6 6 12-13" className="text-emerald-500" strokeWidth="4" />
    </svg>
  );
}

export default function OrderSuccess() {
  const { orderRef } = useParams();
  const [order, setOrder] = useState(null);
  const [state, setState] = useState("loading");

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
        setState(err.response?.status === 401 ? "unauth" : "missing");
      });
    return () => {
      alive = false;
    };
  }, [orderRef]);

  if (state === "loading") {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16 text-center">
        <PageLoader label="Loading your order" className="py-2" />
      </div>
    );
  }

  if (state !== "ready") {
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

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <DeliveryArt />
        <h1 className="mt-4 text-2xl font-bold text-ink md:text-3xl">
          Thank you for your order
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Your order is placed. Keep {rupees(order.total)} ready to pay on
          delivery.
        </p>

        <div className="mt-6 space-y-2 rounded-xl bg-slate-50 px-4 py-3 text-left text-sm">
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
            <span className="font-medium text-ink">Cash on delivery</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-ink">
            <span>Pay on delivery</span>
            <span>{rupees(order.total)}</span>
          </div>
        </div>

        {order.address && (
          <p className="mt-4 text-sm text-slate-500">
            Delivering to {order.address.name}
            {order.address.city ? `, ${order.address.city}` : ""}
            {order.address.state ? `, ${order.address.state}` : ""}
            {order.address.pin ? ` ${order.address.pin}` : ""}
          </p>
        )}

        <div className="mt-7 flex flex-wrap justify-center gap-3">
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
  );
}
