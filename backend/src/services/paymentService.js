const crypto = require("crypto");
const PaymentAttempt = require("../models/paymentAttemptModel");
const User = require("../models/userModel");
const couponService = require("./couponService");
const {
  BAD_REQUEST,
  CONFLICT,
  NOT_FOUND,
  BAD_GATEWAY,
  SERVICE_UNAVAILABLE,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const RAZORPAY_API = "https://api.razorpay.com/v1";
// A checkout attempt is short-lived: the price and stock re-check at verify
// time, so a stale tab cannot charge yesterday's total.
const ATTEMPT_TTL_MS = 15 * 60 * 1000;

const fail = (message, status, expose = false) => {
  const error = new Error(message);
  error.status = status;
  error.expose = expose;
  throw error;
};

const generateRef = (prefix) =>
  `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

const getConfig = () => {
  const keyId = String(process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || "").trim();

  if (keyId || keySecret) {
    if (!keyId || !keySecret) {
      console.error("Razorpay is half configured: set both RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET");
      fail(messages.payment.misconfigured, SERVICE_UNAVAILABLE, true);
    }
    return {
      mode: keyId.startsWith("rzp_live_") ? "live" : "test",
      keyId,
      keySecret,
    };
  }

  // Without keys only a local/dev server may use the simulator. Production
  // refuses online payment rather than accepting fake payments.
  if (process.env.NODE_ENV === "production") {
    fail(messages.payment.notConfigured, SERVICE_UNAVAILABLE, true);
  }
  return { mode: "simulator", keyId: "", keySecret: "" };
};

const gatewayRequest = async (config, method, pathname, body) => {
  const base = String(process.env.RAZORPAY_API_BASE || RAZORPAY_API).replace(/\/+$/, "");
  const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64");
  let response;
  try {
    response = await fetch(`${base}${pathname}`, {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    console.error("Razorpay request failed:", err.message);
    fail(messages.payment.gatewayError, BAD_GATEWAY, true);
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    console.error(
      `Razorpay ${method} ${pathname} failed with ${response.status}:`,
      text.slice(0, 300),
    );
    fail(messages.payment.gatewayError, BAD_GATEWAY, true);
  }
  return data || {};
};

const createGatewayOrder = async (config, { amountPaise, receipt, notes }) => {
  const data = await gatewayRequest(config, "POST", "/orders", {
    amount: amountPaise,
    currency: "INR",
    receipt,
    notes,
  });
  if (!data.id || Number(data.amount) !== amountPaise) {
    console.error("Razorpay returned an unexpected order payload:", JSON.stringify(data).slice(0, 300));
    fail(messages.payment.gatewayError, BAD_GATEWAY, true);
  }
  return data;
};

const verifySignature = ({ orderId, paymentId, signature, secret }) => {
  if (!orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest();
  const given = Buffer.from(String(signature).trim(), "hex");
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

const attemptView = (attempt) => ({
  attemptRef: attempt.attemptRef,
  status:
    attempt.status === "created" && attempt.expiresAt <= new Date() ? "expired" : attempt.status,
  amount: attempt.amount,
  orderRef: attempt.orderRef,
  failureReason: attempt.failureReason || "",
  codes: attempt.codes || [],
  addressId: String(attempt.addressId || ""),
  mode: attempt.mode,
  createdAt: attempt.createdAt,
  paidAt: attempt.paidAt || null,
});

const createOrder = async (userId, body = {}) => {
  const config = getConfig();
  const { response: result } = await couponService.computeQuote(userId, {
    addressId: body.addressId,
    codes: body.codes ?? [],
  });
  if (result.rejected.length) fail(result.rejected[0].reason, BAD_REQUEST);
  if (!Number.isFinite(result.total) || result.total <= 0) {
    fail(messages.payment.zeroTotal, BAD_REQUEST);
  }

  const user = await User.findById(userId).select("name email phone");
  if (!user) fail(messages.auth.userNoLongerExists, NOT_FOUND);

  const amountPaise = Math.round(result.total * 100);
  const orderRef = generateRef("SV");
  const attemptRef = generateRef("PAY");
  const codes = Array.isArray(body.codes)
    ? body.codes.map((code) => String(code).trim().toUpperCase()).filter(Boolean)
    : [];
  const customer = {
    name: user.name || "",
    email: user.email || "",
    phone: result.address.phone || user.phone || "",
  };

  let razorpayOrderId;
  if (config.mode === "simulator") {
    razorpayOrderId = `order_sim_${crypto.randomBytes(8).toString("hex")}`;
  } else {
    const gatewayOrder = await createGatewayOrder(config, {
      amountPaise,
      receipt: orderRef,
      notes: { attemptRef, orderRef, userId: String(userId) },
    });
    razorpayOrderId = gatewayOrder.id;
  }

  const attempt = await PaymentAttempt.create({
    attemptRef,
    user: userId,
    provider: "razorpay",
    mode: config.mode,
    razorpayOrderId,
    amount: result.total,
    currency: "INR",
    addressId: result.address.id,
    codes,
    orderRef,
    customer,
    status: "created",
    expiresAt: new Date(Date.now() + ATTEMPT_TTL_MS),
  });

  return {
    attemptRef: attempt.attemptRef,
    orderRef: attempt.orderRef,
    razorpayOrderId: attempt.razorpayOrderId,
    amount: attempt.amount,
    amountPaise,
    currency: attempt.currency,
    keyId: config.keyId,
    mode: config.mode,
    customer,
    expiresAt: attempt.expiresAt,
  };
};

const paidResult = (attempt) => ({
  paid: true,
  orderRef: attempt.orderRef,
  attemptRef: attempt.attemptRef,
  amount: attempt.amount,
});

const verifyPayment = async (userId, body = {}) => {
  const attempt = await PaymentAttempt.findOne({
    attemptRef: String(body.attemptRef || "").trim(),
    user: userId,
  });
  if (!attempt) fail(messages.payment.attemptNotFound, NOT_FOUND);
  if (attempt.status === "paid") return paidResult(attempt);
  if (attempt.status === "processing") fail(messages.payment.processing, CONFLICT);
  if (attempt.status === "failed" || attempt.status === "expired") {
    fail(attempt.failureReason || messages.payment.notPaid, BAD_REQUEST);
  }
  if (attempt.expiresAt <= new Date()) {
    await PaymentAttempt.updateOne(
      { _id: attempt._id, status: "created" },
      { $set: { status: "expired", failureReason: messages.payment.expired } },
    );
    fail(messages.payment.expired, BAD_REQUEST);
  }

  const config = getConfig();
  const simulator = config.mode === "simulator";
  if (simulator !== (attempt.mode === "simulator")) {
    fail(messages.payment.misconfigured, SERVICE_UNAVAILABLE, true);
  }

  let paymentId;
  if (simulator) {
    if (body.outcome === "failure") {
      const failed = await PaymentAttempt.findOneAndUpdate(
        { _id: attempt._id, status: "created" },
        { $set: { status: "failed", failureReason: messages.payment.failed } },
        { returnDocument: "after" },
      );
      if (failed) {
        return {
          paid: false,
          status: "failed",
          attemptRef: attempt.attemptRef,
          message: messages.payment.failed,
        };
      }
      const latest = await PaymentAttempt.findById(attempt._id);
      if (latest?.status === "paid") return paidResult(latest);
      fail(messages.payment.processing, CONFLICT);
    }
    if (body.outcome !== undefined && body.outcome !== "success") {
      fail(messages.payment.notPaid, BAD_REQUEST);
    }
    paymentId = `pay_sim_${crypto.randomBytes(6).toString("hex")}`;
  } else {
    if (String(body.razorpayOrderId || "") !== attempt.razorpayOrderId) {
      fail(messages.payment.invalidSignature, BAD_REQUEST);
    }
    paymentId = String(body.razorpayPaymentId || "").trim();
    const valid = verifySignature({
      orderId: attempt.razorpayOrderId,
      paymentId,
      signature: body.razorpaySignature,
      secret: config.keySecret,
    });
    if (!valid) fail(messages.payment.invalidSignature, BAD_REQUEST);
  }

  const claimed = await PaymentAttempt.findOneAndUpdate(
    { _id: attempt._id, status: "created" },
    { $set: { status: "processing", razorpayPaymentId: paymentId } },
    { returnDocument: "after" },
  );
  if (!claimed) {
    const latest = await PaymentAttempt.findById(attempt._id);
    if (latest?.status === "paid") return paidResult(latest);
    if (latest?.status === "failed" || latest?.status === "expired") {
      fail(latest.failureReason || messages.payment.notPaid, BAD_REQUEST);
    }
    fail(messages.payment.processing, CONFLICT);
  }

  const paidAt = new Date();
  try {
    const result = await couponService.checkout(
      userId,
      { addressId: attempt.addressId, codes: attempt.codes, },
      {
        orderRef: attempt.orderRef,
        paymentMethod: "razorpay",
        paymentStatus: "paid",
        razorpayOrderId: attempt.razorpayOrderId,
        razorpayPaymentId: paymentId,
        paidAt,
        expectedTotal: attempt.amount,
      },
    );
    await PaymentAttempt.updateOne(
      { _id: attempt._id },
      { $set: { status: "paid", paidAt, razorpayPaymentId: paymentId } },
    );
    return {
      paid: true,
      orderRef: result.orderRef,
      attemptRef: attempt.attemptRef,
      amount: result.total,
    };
  } catch (err) {
    // The gateway already took (or simulated) the money; a cart change now
    // must not silently report a normal checkout error.
    const reason =
      err.status && err.status < 500 ? String(err.message || "").slice(0, 300) : "";
    console.error("Verified payment could not be placed as an order:", attempt.attemptRef, err);
    await PaymentAttempt.updateOne(
      { _id: attempt._id },
      { $set: { status: "failed", failureReason: reason } },
    );
    fail(messages.payment.orderNotPlaced, CONFLICT);
  }
};

const abandon = async (userId, body = {}) => {
  const attempt = await PaymentAttempt.findOne({
    attemptRef: String(body.attemptRef || "").trim(),
    user: userId,
  });
  if (!attempt) fail(messages.payment.attemptNotFound, NOT_FOUND);

  if (attempt.status === "created") {
    const reason =
      String(body.reason || messages.payment.cancelled).trim().slice(0, 200) ||
      messages.payment.cancelled;
    await PaymentAttempt.updateOne(
      { _id: attempt._id, status: "created" },
      { $set: { status: "failed", failureReason: reason } },
    );
  }
  const latest = await PaymentAttempt.findById(attempt._id);
  return attemptView(latest);
};

const getAttempt = async (userId, attemptRef) => {
  const attempt = await PaymentAttempt.findOne({
    attemptRef: String(attemptRef || "").trim(),
    user: userId,
  });
  if (!attempt) fail(messages.payment.attemptNotFound, NOT_FOUND);
  return attemptView(attempt);
};

const payWithWallet = async (userId, body = {}) => {
  const result = await couponService.checkout(
    userId,
    { addressId: body.addressId, codes: body.codes ?? [] },
    {
      paymentMethod: "wallet",
      paymentStatus: "paid",
      paidAt: new Date(),
      debitWallet: true,
    },
  );
  return {
    orderRef: result.orderRef,
    total: result.total,
    paymentMethod: "wallet",
    walletBalance: result.walletBalance,
  };
};

module.exports = {
  createOrder,
  verifyPayment,
  abandon,
  getAttempt,
  payWithWallet,
  verifySignature,
};
