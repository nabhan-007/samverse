import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import useAuth from "../api/auth";
import { getPaymentAttempt, verifyPayment } from "../api/cart";
import { useShop } from "../context/ShopContext";
import { rupees } from "../utils/money";
import PageLoader from "../components/PageLoader";

function FailureMark() {
  return (
    <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-red-50 text-red-600 ring-8 ring-red-50/60 md:mx-0">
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
        <path d="m9 9 6 6M15 9l-6 6" />
      </svg>
    </span>
  );
}

export default function PaymentFailed() {
  const user = useAuth();
  const { refreshCart } = useShop();
  const { attemptRef } = useParams();
  const [attempt, setAttempt] = useState(null);
  const [state, setState] = useState("loading");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    getPaymentAttempt(attemptRef)
      .then((data) => {
        if (!alive) return;
        setAttempt(data);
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
  }, [attemptRef, user, reload]);

  if (!user) {
    return <Navigate to={`/signin?next=/payment-failed/${attemptRef}`} replace />;
  }

  // A processing attempt was already verified once, so retrying is safe and
  // needs no new gateway proof.
  const checkAgain = async () => {
    setState("loading");
    try {
      const result = await verifyPayment({ attemptRef });
      if (result?.paid) await refreshCart();
    } catch {
      /* the reload below shows the recorded outcome */
    }
    setReload((n) => n + 1);
  };

  if (state === "loading") {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16 text-center">
        <PageLoader label="Checking your payment" className="py-2" />
      </div>
    );
  }

  if (state !== "ready") {
    if (state === "error") {
      return (
        <div className="mx-auto w-full max-w-[640px] px-4 py-16">
          <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-ink">Couldn&apos;t check your payment</h1>
            <p className="mt-2 text-sm text-slate-500">
              We couldn&apos;t load this payment right now. Try again in a moment.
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
                to="/cart"
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to cart
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-ink">Payment not found</h1>
          <p className="mt-2 text-sm text-slate-500">
            {state === "unauth"
              ? "Sign in with the account that started this payment to view it."
              : "We could not find a payment with this reference."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/cart"
              className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Back to cart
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

  if (attempt.status === "paid") {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-ink">This payment was successful</h1>
          <p className="mt-2 text-sm text-slate-500">
            Your order {attempt.orderRef} is confirmed.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to={`/order-success/${attempt.orderRef}`}
              className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              View order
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

  if (attempt.status === "processing") {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-ink">Payment is being confirmed</h1>
          <p className="mt-2 text-sm text-slate-500">
            We are still confirming your payment of {rupees(attempt.amount)}. Check again in a
            moment.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={checkAgain}
              className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Check again
            </button>
            <Link
              to="/orders"
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              View orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (attempt.status === "paid_unplaced") {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-10 md:py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm md:p-10">
          <h1 className="text-2xl font-bold text-ink md:text-3xl">
            Payment received, order not placed
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            We received your payment of {rupees(attempt.amount)}, but your order could not be
            placed. Please contact support before trying again.
          </p>
          {attempt.failureReason && (
            <p
              role="status"
              className="mx-auto mt-4 max-w-md rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
            >
              {attempt.failureReason}
            </p>
          )}
          <p className="mt-4 text-xs text-slate-500">
            Payment reference{" "}
            <span className="font-mono font-semibold text-slate-700">{attempt.attemptRef}</span>
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/cart"
              className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Back to cart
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

  if (attempt.status === "created") {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-10 md:py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm md:p-10">
          <h1 className="text-2xl font-bold text-ink md:text-3xl">Payment not confirmed yet</h1>
          <p className="mt-2 text-sm text-slate-500">
            We have not received confirmation for this payment
            {attempt.amount ? ` of ${rupees(attempt.amount)}` : ""}. If money was deducted from
            your account, check your orders or contact support before trying again.
          </p>
          <p className="mt-4 text-xs text-slate-500">
            Payment reference{" "}
            <span className="font-mono font-semibold text-slate-700">{attempt.attemptRef}</span>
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
              Check again
            </button>
            <Link
              to="/orders"
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              View orders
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

  const retry = new URLSearchParams();
  if (attempt.addressId) retry.set("address", attempt.addressId);
  if (attempt.codes?.length) retry.set("codes", attempt.codes.join(","));
  const retryTo = `/checkout${retry.toString() ? `?${retry.toString()}` : ""}`;
  const reason = attempt.failureReason || "The payment was not completed.";

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 py-10 md:py-14">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm md:p-10">
        <FailureMark />
        <h1 className="mt-5 text-2xl font-bold text-ink md:text-3xl">Payment failed</h1>
        <p className="mt-2 text-sm text-slate-500">
          Your payment of {rupees(attempt.amount)} did not go through. No order was
          placed and your cart is still saved.
        </p>
        <p role="status" className="mx-auto mt-4 max-w-md rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {reason}
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to={retryTo}
            className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Try payment again
          </Link>
          <Link
            to="/cart"
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to cart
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
