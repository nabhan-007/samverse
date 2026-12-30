import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../api/auth";
import api, { assetUrl } from "../api/axios";
import {
  cancelPayment,
  checkout,
  createPaymentOrder,
  getCart,
  getPaymentAttempt,
  getWallet,
  listApplicableCoupons,
  payWithWallet,
  quoteCoupons,
  verifyPayment,
} from "../api/cart";
import AddressForm from "../components/profile/AddressForm";
import PageLoader from "../components/PageLoader";
import { useShop } from "../context/ShopContext";
import { rupees } from "../utils/money";
import { toast } from "../utils/toast";
import { pickAddressId, quoteMatches, resolveQuoteCodes } from "../utils/checkout";
import loadRazorpay from "../utils/razorpay";
import useDialog from "../utils/useDialog";

function Section({ step, title, summary, open, canOpen, onOpen, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <button
        type="button"
        disabled={!canOpen}
        onClick={onOpen}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
            open ? "bg-brand text-white" : "bg-slate-100 text-slate-600"
          }`}
        >
          {step}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold text-ink">{title}</span>
          {!open && summary && (
            <span className="block truncate text-sm tabular-nums text-slate-500">{summary}</span>
          )}
        </span>
        {!open && canOpen && (
          <span className="shrink-0 text-sm font-semibold text-brand">Change</span>
        )}
      </button>
      {open && (
        <div className="border-t border-slate-100 px-5 py-4">{children}</div>
      )}
    </section>
  );
}

export default function Checkout() {
  const user = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refreshCart } = useShop();

  const [items, setItems] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState("address");

  const [code, setCode] = useState("");
  // Coupons applied in the cart arrive in the URL, so checkout shows the same
  // discounted total the shopper just saw.
  const [codes, setCodes] = useState(() =>
    String(params.get("codes") || "")
      .split(",")
      .map((value) => value.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 1),
  );
  const [quote, setQuote] = useState(null);
  const [applicable, setApplicable] = useState([]);
  const [showAllCoupons, setShowAllCoupons] = useState(false);
  const quoteSeq = useRef(0);
  const initialCodes = useRef(codes);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [codeNotice, setCodeNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [pendingRef, setPendingRef] = useState("");
  const [hasRetry, setHasRetry] = useState(false);
  const retryPayloadRef = useRef(null);
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [gateway, setGateway] = useState(null);
  const [walletBalance, setWalletBalance] = useState(null);
  const aliveRef = useRef(true);
  const codBlocked = items.some((item) => item.codEligible === false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(
    async (isAlive) => {
      const alive = () => !isAlive || isAlive();
      setLoading(true);
      setError("");
      try {
        const [cart, addr] = await Promise.all([
          getCart(),
          api.get("/user/addresses").then((r) => r.data.data),
        ]);
        if (!alive()) return;
        if (!cart.items?.length) {
          navigate("/cart", {
            replace: true,
            state: { notice: "Your cart is empty. Add something before checking out." },
          });
          return;
        }
        const list = addr.addresses || addr || [];
        setItems(cart.items);
        if (cart.items.some((item) => item.codEligible === false)) {
          setPaymentMethod((current) => (current === "cod" ? "razorpay" : current));
        }
        setAddresses(list);
        setAddressId(pickAddressId(list, params.get("address")));
        if (list.length === 0) setEditing("new");
      } catch (err) {
        if (alive())
          setError(err.response?.data?.message || "Could not load checkout");
      } finally {
        if (alive()) setLoading(false);
      }
    },
    [navigate, params],
  );

  useEffect(() => {
    if (!user) return;
    let alive = true;
    queueMicrotask(() => {
      if (alive) load(() => alive);
    });
    return () => {
      alive = false;
    };
  }, [user, load]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    getWallet()
      .then((data) => {
        if (alive) setWalletBalance(data.balance ?? 0);
      })
      .catch(() => {
        if (alive) setWalletBalance(null);
      });
    return () => {
      alive = false;
    };
  }, [user]);

  // Applicable coupons depend on the chosen address and on the codes already
  // applied, so a coupon that would conflict never shows up as a choice.
  useEffect(() => {
    if (!user || !addressId) {
      queueMicrotask(() => setApplicable([]));
      return;
    }
    let alive = true;
    listApplicableCoupons(addressId, codes)
      .then((data) => {
        if (alive) setApplicable(data.applicable || []);
      })
      .catch(() => {
        if (alive) setApplicable([]);
      });
    return () => {
      alive = false;
    };
  }, [user, addressId, codes]);

  const clearQuote = useCallback(() => {
    quoteSeq.current += 1;
    setQuote(null);
    setBusy(false);
    setCodeNotice("");
  }, []);

  // One path for every quote: manual codes, URL codes and address changes all
  // drop refused codes, report why beside the coupon field, and ignore stale replies.
  const applyQuote = useCallback(async (next, forAddressId) => {
    setBusy(true);
    setNotice("");
    setCodeNotice("");
    const seq = ++quoteSeq.current;
    try {
      const result = await quoteCoupons(next, forAddressId);
      if (seq !== quoteSeq.current) return null;
      const { kept, rejected, reason } = resolveQuoteCodes(next, result);
      setCodes(kept);
      setQuote({ ...result, codes: kept, addressId: forAddressId });
      if (rejected.length) {
        setCodeNotice(reason);
        toast(`${rejected[0].code}: ${rejected[0].reason}`);
      }
      return kept;
    } catch (err) {
      if (seq === quoteSeq.current) {
        setCodeNotice(err.response?.data?.message || "Could not apply that code");
      }
      return null;
    } finally {
      if (seq === quoteSeq.current) setBusy(false);
    }
  }, []);

  const selectAddress = (id) => {
    setAddressId(id);
    if (!codes.length) {
      clearQuote();
      return;
    }
    void applyQuote(codes, id);
  };

  const onAddressSaved = async (saved) => {
    setEditing(null);
    try {
      const addr = await api.get("/user/addresses").then((r) => r.data.data);
      setAddresses(addr.addresses || addr || []);
    } catch {
      /* the saved address below still advances the flow */
    }
    setAddressId(saved._id);
    if (codes.length) await applyQuote(codes, saved._id);
    else clearQuote();
    setOpen("payment");
  };

  const applyCoupon = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    if (await applyQuote([code.trim().toUpperCase()], addressId)) setCode("");
  };

  const toggleCoupon = async (value) => {
    const next = codes.includes(value) ? [] : [value];
    if (next.length === 0) {
      setCodes([]);
      clearQuote();
      return;
    }
    await applyQuote(next, addressId);
  };

  const removeCoupon = async (value) => {
    const next = codes.filter((c) => c !== value);
    setCodes(next);
    if (next.length === 0) {
      clearQuote();
      return;
    }
    await applyQuote(next, addressId);
  };

  // Quote the coupons that came from the cart once the chosen address is known.
  // A ref keeps this from re-running on every later address change.
  const quotedInitial = useRef(false);
  useEffect(() => {
    if (!user || !addressId || quotedInitial.current) return;
    if (initialCodes.current.length === 0) return;
    quotedInitial.current = true;
    queueMicrotask(() => {
      void applyQuote(initialCodes.current, addressId);
    });
  }, [user, addressId, applyQuote]);

  const finishPayment = async (order, payload) => {
    retryPayloadRef.current = payload || null;
    setHasRetry(Boolean(payload));
    setPlacing(true);
    setNotice("");
    try {
      try {
        const result = await verifyPayment({ attemptRef: order.attemptRef, ...payload });
        if (!aliveRef.current) return;
        if (result.paid) {
          await refreshCart();
          if (!aliveRef.current) return;
          navigate(`/order-success/${result.orderRef}`, { replace: true });
        } else {
          navigate(`/payment-failed/${order.attemptRef}`, { replace: true });
        }
        return;
      } catch {
        // Never cancel here: the gateway may already have captured the money.
      }
      // Re-read what the server recorded and route from that instead.
      for (let poll = 0; poll < 4; poll += 1) {
        let attempt;
        try {
          attempt = await getPaymentAttempt(order.attemptRef);
        } catch {
          if (!aliveRef.current) return;
          setGateway(null);
          setPendingRef(order.attemptRef);
          setNotice(
            "We could not confirm this payment yet. Please check your orders before trying again.",
          );
          return;
        }
        if (!aliveRef.current) return;
        if (attempt.status === "paid") {
          await refreshCart();
          if (!aliveRef.current) return;
          navigate(`/order-success/${attempt.orderRef}`, { replace: true });
          return;
        }
        if (["failed", "expired", "paid_unplaced"].includes(attempt.status)) {
          navigate(`/payment-failed/${order.attemptRef}`, { replace: true });
          return;
        }
        if (attempt.status === "created" && poll === 0) {
          // The verify request may have been dropped before it reached the server.
          try {
            const retried = await verifyPayment({ attemptRef: order.attemptRef, ...payload });
            if (!aliveRef.current) return;
            if (retried.paid) {
              await refreshCart();
              if (!aliveRef.current) return;
              navigate(`/order-success/${retried.orderRef}`, { replace: true });
            } else {
              if (!aliveRef.current) return;
              navigate(`/payment-failed/${order.attemptRef}`, { replace: true });
            }
            return;
          } catch {
            // fall through to the next poll
          }
        }
        if (poll === 3) {
          if (!aliveRef.current) return;
          setGateway(null);
          setPendingRef(order.attemptRef);
          setNotice(
            attempt.status === "processing"
              ? "Payment is still being confirmed. Please check your orders in a moment."
              : "We could not confirm this payment yet. Please check your orders before trying again.",
          );
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } finally {
      if (aliveRef.current) setPlacing(false);
    }
  };

  const failAttempt = async (order, reason) => {
    await cancelPayment(order.attemptRef, reason).catch(() => {});
    navigate(`/payment-failed/${order.attemptRef}`, { replace: true });
  };

  const openRazorpay = async (order) => {
    try {
      const Razorpay = await loadRazorpay();
      let settled = false;
      let lastFailure = "";
      const instance = new Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        order_id: order.razorpayOrderId,
        name: "Samverse",
        description: "Order payment",
        prefill: order.customer,
        theme: { color: "#1a44d6" },
        handler: (response) => {
          settled = true;
          void finishPayment(order, {
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          });
        },
        modal: {
          ondismiss: () => {
            if (settled) return;
            void failAttempt(order, lastFailure || "Payment cancelled by shopper.");
          },
        },
      });
      instance.on?.("payment.failed", (response) => {
        lastFailure = response?.error?.description || "Payment failed. Please try again.";
      });
      instance.open();
      setPlacing(false);
    } catch {
      await cancelPayment(order.attemptRef, "Could not open Razorpay checkout.").catch(() => {});
      setNotice("Could not open Razorpay checkout. Please try again.");
      setOpen("review");
      setGateway(null);
      setPlacing(false);
    }
  };

  const placeOrder = async () => {
    if (placing || pendingRef) return;
    setPlacing(true);
    setNotice("");
    try {
      if (paymentMethod === "cod") {
        const result = await checkout(codes, addressId);
        await refreshCart();
        navigate(`/order-success/${result.orderRef}`, { replace: true });
        return;
      }
      if (paymentMethod === "wallet") {
        const result = await payWithWallet(codes, addressId);
        await refreshCart();
        navigate(`/order-success/${result.orderRef}`, { replace: true });
        return;
      }
      const order = await createPaymentOrder(codes, addressId);
      if (order.mode === "simulator") {
        setGateway(order);
        setPlacing(false);
        return;
      }
      await openRazorpay(order);
    } catch (err) {
      setNotice(err.response?.data?.message || "Could not place your order");
      setOpen("review");
      setPlacing(false);
    }
  };

  const closeSimulator = async () => {
    if (!gateway || placing) return;
    setPlacing(true);
    await failAttempt(gateway, "Payment cancelled by shopper.");
  };
  const simRef = useDialog(closeSimulator, Boolean(gateway));

  if (!user) return <Navigate to="/signin?next=/checkout" replace />;

  const selected = addresses.find((a) => a._id === addressId);
  const activeQuote = quoteMatches(quote, codes, addressId) ? quote : null;
  const subtotal = activeQuote
    ? activeQuote.subtotal
    : items.filter((i) => i.available).reduce((s, i) => s + i.lineTotal, 0);
  const discount = activeQuote?.totalDiscount || 0;
  const total = activeQuote ? activeQuote.total : subtotal;
  const blocked = items.some((item) => item.available === false);
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);

  const addressSummary = selected
    ? [
        selected.name,
        [selected.city, selected.state, selected.pin].filter(Boolean).join(", "),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-8 md:px-8">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Checkout</h1>
      <p className="mt-1 text-sm text-slate-500">
        Address, payment, then review. Your order is confirmed on the last step.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600"
        >
          <span>{error}</span>
          {!loading && (
            <button
              type="button"
              onClick={() => load(() => aliveRef.current)}
              className="font-semibold underline"
            >
              Retry
            </button>
          )}
        </div>
      )}
      {notice && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{notice}</p>
      )}
      {pendingRef && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
        >
          <span>Do not start a new payment until this one is resolved.</span>
          {hasRetry && (
            <button
              type="button"
              onClick={() => finishPayment({ attemptRef: pendingRef }, retryPayloadRef.current)}
              disabled={placing}
              className="font-semibold underline hover:text-amber-900 disabled:opacity-60"
            >
              Retry confirmation
            </button>
          )}
          <Link
            to={`/payment-failed/${pendingRef}`}
            className="font-semibold underline hover:text-amber-900"
          >
            Check payment status
          </Link>
          <Link to="/orders" className="font-semibold underline hover:text-amber-900">
            View orders
          </Link>
        </div>
      )}
      {codeNotice && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          {codeNotice}
        </p>
      )}

      {loading ? (
        <PageLoader label="Loading checkout" />
      ) : error ? null : (
        <div className="mt-6 space-y-4">
          <Section
            step={1}
            title="Delivery address"
            summary={addressSummary}
            open={open === "address"}
            canOpen
            onOpen={() => setOpen("address")}
          >
            {editing ? (
              <AddressForm
                initial={editing === "new" ? undefined : editing}
                onSaved={onAddressSaved}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                {addresses.length === 0 && (
                  <p className="text-sm text-slate-500">
                    No saved address yet. Add one to continue.
                  </p>
                )}
                <div className="space-y-2.5">
                  {addresses.map((a) => (
                    <label
                      key={a._id}
                      className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${
                        a._id === addressId
                          ? "border-brand bg-brand/5"
                          : "border-slate-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="delivery-address"
                        checked={a._id === addressId}
                        onChange={() => selectAddress(a._id)}
                        className="mt-1 accent-brand"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink">{a.name}</span>
                          {a.label && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              {a.label}
                            </span>
                          )}
                          {a.isDefault && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Default
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-sm text-slate-600">{a.address}</span>
                        <span className="block text-sm text-slate-600">
                          {[a.city, a.state, a.pin].filter(Boolean).join(", ")}
                        </span>
                        {a.phone && (
                          <span className="block text-sm text-slate-600">{a.phone}</span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setEditing(a);
                        }}
                        className="h-fit shrink-0 text-sm font-semibold text-brand hover:underline"
                      >
                        Edit
                      </button>
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setEditing("new")}
                  className="mt-3 text-sm font-semibold text-brand hover:underline"
                >
                  + Add a new address
                </button>
                <div className="mt-5">
                  <button
                    disabled={!addressId}
                    onClick={() => setOpen("payment")}
                    className="h-11 rounded-lg bg-brand px-6 text-sm font-semibold text-white disabled:bg-slate-300"
                  >
                    Deliver to this address
                  </button>
                </div>
              </>
            )}
          </Section>

          <Section
            step={2}
            title="Payment"
            summary={
              paymentMethod === "cod"
                ? "Cash on delivery · Pay on delivery"
                : paymentMethod === "wallet"
                  ? `Wallet balance · ${rupees(walletBalance || 0)}`
                  : "Pay online · Razorpay"
            }
            open={open === "payment"}
            canOpen={Boolean(addressId)}
            onOpen={() => setOpen("payment")}
          >
            <div className="space-y-3">
              <label
                className={`flex gap-3 rounded-xl border p-4 ${
                  codBlocked ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                } ${
                  paymentMethod === "cod" ? "border-brand bg-brand/5" : "border-slate-200"
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  value="cod"
                  checked={paymentMethod === "cod"}
                  disabled={codBlocked}
                  onChange={() => setPaymentMethod("cod")}
                  className="mt-1 accent-brand"
                />
                <span>
                  <span className="block font-semibold text-ink">Cash on delivery</span>
                  <span className="mt-0.5 block text-sm text-slate-600">
                    Pay on delivery when your order arrives. Cash or UPI accepted at
                    your door.
                    {codBlocked && " Not available for one or more items in your cart."}
                  </span>
                </span>
              </label>
              <label
                className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${
                  paymentMethod === "razorpay"
                    ? "border-brand bg-brand/5"
                    : "border-slate-200"
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  value="razorpay"
                  checked={paymentMethod === "razorpay"}
                  onChange={() => setPaymentMethod("razorpay")}
                  className="mt-1 accent-brand"
                />
                <span>
                  <span className="block font-semibold text-ink">Pay online</span>
                  <span className="mt-0.5 block text-sm text-slate-600">
                    UPI, cards, netbanking and wallets via Razorpay. Secured by
                    Razorpay.
                  </span>
                </span>
              </label>
              {walletBalance !== null && walletBalance > 0 && (
                <label
                  className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${
                    paymentMethod === "wallet"
                      ? "border-brand bg-brand/5"
                      : "border-slate-200"
                  } ${walletBalance < total ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <input
                    type="radio"
                    name="payment"
                    value="wallet"
                    checked={paymentMethod === "wallet"}
                    disabled={walletBalance < total}
                    onChange={() => setPaymentMethod("wallet")}
                    className="mt-1 accent-brand"
                  />
                  <span>
                    <span className="block font-semibold text-ink">
                      Pay from wallet
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-600">
                      Balance {rupees(walletBalance)}.
                      {walletBalance < total
                        ? " Not enough to cover this order."
                        : " The order total is deducted instantly."}
                    </span>
                  </span>
                </label>
              )}
            </div>
            <p className="mt-3 text-sm text-slate-500">
              {paymentMethod === "cod"
                ? "No online payment is taken now. Double-check the amount in the review step."
                : paymentMethod === "wallet"
                  ? "The total comes off your wallet balance right away. Cancelled orders and approved returns are refunded to your wallet."
                  : "You will complete payment on Razorpay's secure checkout. Your cart stays saved if payment is cancelled."}
            </p>
            <div className="mt-5">
              <button
                onClick={() => setOpen("review")}
                className="h-11 rounded-lg bg-brand px-6 text-sm font-semibold text-white"
              >
                Continue to review
              </button>
            </div>
          </Section>

          <Section
            step={3}
            title="Review & place order"
            summary={`${itemCount} item${itemCount === 1 ? "" : "s"} · ${rupees(total)}`}
            open={open === "review"}
            canOpen={Boolean(addressId)}
            onOpen={() => setOpen("review")}
          >
            <div className="divide-y divide-slate-100">
              {items.map((item) => (
                <div
                  key={`${item.productId || item._id}-${item.variantId || ""}`}
                  className="flex items-center gap-3 py-3"
                >
                  <img
                    src={assetUrl(item.image || item.images?.[0]?.url)}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                    className="h-14 w-14 shrink-0 rounded-lg border border-slate-100 bg-white object-contain p-1"
                  />
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/products/${item.productId || item._id}`}
                      className="truncate text-sm font-semibold text-ink hover:text-brand"
                    >
                      {item.name}
                    </Link>
                    {item.variantLabel && (
                      <p className="mt-0.5 text-xs text-slate-500">{item.variantLabel}</p>
                    )}
                    {item.available === false && (
                      <p className="mt-0.5 text-xs font-semibold text-red-600">
                        Unavailable. Cannot be ordered.
                      </p>
                    )}
                  </div>
                  <span className="text-sm tabular-nums text-slate-500">× {item.quantity}</span>
                  <span className="w-24 text-right text-sm font-semibold text-ink tabular-nums">
                    {rupees(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            <form onSubmit={applyCoupon} className="mt-5 max-w-[420px]">
              <label htmlFor="checkout-coupon" className="text-xs font-medium text-slate-500">
                Coupon code
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="checkout-coupon"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="off"
                  placeholder="e.g. EID50"
                  className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm uppercase outline-none focus:border-brand"
                />
                <button
                  type="submit"
                  disabled={busy || !code.trim()}
                  className="h-10 rounded-lg border border-brand px-3 text-xs font-semibold text-brand disabled:opacity-40"
                >
                  Apply
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">One coupon per order. Applying a new code replaces the current one.</p>
            </form>

            {applicable.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">
                  Available for this address:
                </span>
                {(showAllCoupons ? applicable : applicable.slice(0, 3)).map((c) => {
                  const applied = c.applied || codes.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      disabled={busy}
                      aria-pressed={Boolean(applied)}
                      onClick={() => toggleCoupon(c.code)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-50 ${
                        applied
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {c.code} · saves {rupees(c.discount)}
                    </button>
                  );
                })}
                {applicable.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllCoupons((v) => !v)}
                    className="text-xs font-semibold text-brand hover:underline"
                  >
                    {showAllCoupons ? "Show fewer" : `View all ${applicable.length} coupons`}
                  </button>
                )}
              </div>
            )}

            {codes.length > 0 && (
              <div className="mt-3 space-y-1">
                {codes.map((value) => {
                  const row = activeQuote?.discounts.find((d) => d.code === value);
                  return (
                    <div
                      key={value}
                      className="flex items-center justify-between text-xs text-emerald-700"
                    >
                      <span>
                        {value}{" "}
                        <button
                          type="button"
                          onClick={() => removeCoupon(value)}
                          aria-label={`Remove coupon ${value}`}
                          className="text-slate-400"
                        >
                          ✕
                        </button>
                      </span>
                      {row && <span>−{rupees(row.discount)}</span>}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-600 tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{rupees(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Coupon savings</span>
                  <span>−{rupees(discount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Delivery</span>
                <span className="text-emerald-700">Free</span>
              </div>
              <div className="flex justify-between">
                <span>Taxes</span>
                <span>Included</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-ink">
                <span>Total</span>
                <span>{rupees(total)}</span>
              </div>
            </div>

            {blocked && (
              <p className="mt-3 text-sm font-medium text-red-600">
                One or more items are unavailable. Remove them from your cart to
                continue.
              </p>
            )}

            <button
              type="button"
              onClick={placeOrder}
              disabled={
                placing ||
                Boolean(pendingRef) ||
                busy ||
                blocked ||
                !addressId ||
                (codes.length > 0 && !activeQuote) ||
                (paymentMethod === "wallet" && (walletBalance === null || walletBalance < total))
              }
              aria-busy={placing}
              className="mt-5 h-12 w-full rounded-lg bg-brand text-sm font-semibold text-white tabular-nums disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {placing
                ? paymentMethod === "razorpay"
                  ? "Opening payment…"
                  : "Placing your order…"
                : `Place order · ${rupees(total)}`}
            </button>
            <p className="mt-2 text-center text-xs text-slate-400">
              {paymentMethod === "cod"
                ? `Pay ${rupees(total)} on delivery. Cash on delivery, no payment taken now.`
                : paymentMethod === "wallet"
                  ? `Pay ${rupees(total)} from your wallet balance.`
                  : `Pay ${rupees(total)} online on Razorpay's secure checkout.`}
            </p>
          </Section>
        </div>
      )}

      {gateway && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4">
          <div
            ref={simRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sim-payment-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl outline-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
                  Razorpay test mode
                </p>
                <h2 id="sim-payment-title" className="mt-1 text-xl font-bold text-ink">
                  Test payment simulator
                </h2>
              </div>
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
                Simulator
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              No real Razorpay keys are configured on this server. Use this local
              simulator to test the payment success and failure flows.
            </p>
            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Order reference</span>
                <span className="font-mono text-xs font-semibold text-ink">
                  {gateway.orderRef}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-base font-bold text-ink">
                <span>Amount</span>
                <span>{rupees(gateway.amount)}</span>
              </div>
            </div>
            <div className="mt-5 grid gap-2">
              <button
                type="button"
                onClick={() => finishPayment(gateway, { outcome: "success" })}
                disabled={placing}
                className="h-11 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark disabled:bg-slate-300"
              >
                {placing ? "Confirming payment…" : `Pay ${rupees(gateway.amount)}`}
              </button>
              <button
                type="button"
                onClick={() => finishPayment(gateway, { outcome: "failure" })}
                disabled={placing}
                className="h-11 rounded-lg border border-red-300 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Fail payment
              </button>
              <button
                type="button"
                onClick={closeSimulator}
                disabled={placing}
                className="h-10 rounded-lg text-sm font-semibold text-slate-500 hover:text-slate-700 disabled:opacity-50"
              >
                Cancel payment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
