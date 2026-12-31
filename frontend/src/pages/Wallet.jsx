import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import useAuth from "../api/auth";
import { getWallet } from "../api/cart";
import PageLoader from "../components/PageLoader";
import { formatDate } from "../utils/date";
import { rupees } from "../utils/money";

const REASONS = {
  order_payment: "Order payment",
  order_cancel_refund: "Refund for cancelled order",
  order_return_refund: "Refund for returned item",
  referral_reward: "Referral reward",
  referral_clawback: "Referral reward reversed after refund",
};

export default function Wallet() {
  const user = useAuth();
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    queueMicrotask(() => {
      if (!alive) return;
      setLoading(true);
      setError("");
      getWallet()
        .then((data) => {
          if (alive) setWallet(data);
        })
        .catch((err) => {
          if (alive) setError(err.response?.data?.message || "Could not load your wallet");
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    });
    return () => {
      alive = false;
    };
  }, [user, reload]);

  if (!user) return <Navigate to="/signin?next=/wallet" replace />;

  const transactions = wallet?.transactions || [];
  const pendingReferrals = wallet?.pendingReferrals || [];

  return (
    <div className="mx-auto w-full max-w-[900px] px-4 py-8 md:px-8">
      <nav className="text-xs text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand">Home</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">Wallet</span>
      </nav>
      <h1 className="mt-3 text-2xl font-bold text-ink md:text-3xl">My wallet</h1>
      <p className="mt-1 text-sm text-slate-500">
        Refunds for cancelled orders and approved returns are credited here. Use your
        balance at checkout.
      </p>

      {loading ? (
        <PageLoader label="Loading wallet" />
      ) : error ? (
        <div role="alert" className="mt-8 rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
          <p className="text-sm text-red-600">{error}</p>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className="mt-4 h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              Available balance
            </p>
            <p className="mt-1 text-3xl font-bold text-ink tabular-nums">
              {rupees(wallet?.balance || 0)}
            </p>
            {(wallet?.balance || 0) < 0 && (
              <p role="note" className="mt-1 text-xs text-slate-600">
                Your balance is negative because a referral reward was reversed after a
                refund. It will be adjusted against future credits and refunds.
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                to="/cart"
                className="inline-flex h-10 items-center rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Go to cart
              </Link>
              <Link
                to="/orders"
                className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                My orders
              </Link>
            </div>
          </section>

          {pendingReferrals.length > 0 && (
            <section
              className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/60 p-6"
              aria-labelledby="wallet-pending-heading"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="wallet-pending-heading" className="text-base font-bold text-ink">
                  Pending referral rewards
                </h2>
                <p className="text-sm font-semibold text-amber-800 tabular-nums">
                  {rupees(wallet?.pendingReferralTotal || 0)}
                </p>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Released to your balance after the order is delivered and its return window
                closes.
              </p>
              <ul className="mt-3 divide-y divide-amber-200/70 rounded-xl border border-amber-200 bg-white">
                {pendingReferrals.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {row.title || "Referral reward"}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {row.releaseAt
                          ? `Releases ${formatDate(row.releaseAt)}`
                          : "Releases after delivery and the return window"}
                        {row.orderRef && (
                          <>
                            {" · "}
                            <Link
                              to={`/orders/${row.orderRef}`}
                              className="font-mono font-semibold text-brand hover:underline"
                            >
                              {row.orderRef}
                            </Link>
                          </>
                        )}
                      </p>
                    </div>
                    <p className="text-sm font-bold text-amber-800 tabular-nums">
                      +{rupees(row.amount)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-6" aria-labelledby="wallet-tx-heading">
            <h2 id="wallet-tx-heading" className="text-base font-bold text-ink">
              Transactions
            </h2>
            {transactions.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-slate-200 bg-white py-14 text-center text-sm text-slate-500">
                No wallet transactions yet
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {transactions.map((entry) => {
                  const credit = entry.type === "credit";
                  return (
                    <li key={entry.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink">
                          {REASONS[entry.reason] || entry.note || entry.reason}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatDate(entry.createdAt)}
                          {entry.orderRef && (
                            <>
                              {" · "}
                              <Link
                                to={`/orders/${entry.orderRef}`}
                                className="font-mono font-semibold text-brand hover:underline"
                              >
                                {entry.orderRef}
                              </Link>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        <p
                          className={`text-sm font-bold ${
                            credit ? "text-emerald-700" : "text-slate-700"
                          }`}
                        >
                          {credit ? "+" : "−"}
                          {rupees(entry.amount)}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Balance {rupees(entry.balanceAfter)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
