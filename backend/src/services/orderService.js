const mongoose = require("mongoose");
const Order = require("../models/orderModel");
const Product = require("../models/productModel");
const User = require("../models/userModel");
const Variant = require("../models/variantModel");
const WalletTransaction = require("../models/walletTransactionModel");
const couponService = require("./couponService");
const walletService = require("./walletService");
const referralRewardService = require("./referralRewardService");
const { returnWindowDays } = require("../utils/returnWindow");
const { activeSubtotal, dueAfterDiscount, settledShare } = require("../utils/orderAmounts");
const { BAD_REQUEST, CONFLICT, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

// Reverses the referral reward earned by a fully refunded order. Runs in the
// refund transaction; the balance may go negative if the reward was spent.
const clawbackReferral = async (order, session) => {
  const orderRef = typeof order.orderRef === "string" ? order.orderRef.trim() : "";
  if (!orderRef) return;
  const reward = await WalletTransaction.findOne({
    user: order.user,
    reason: "referral_reward",
    orderRef,
  })
    .select("amount")
    .session(session);
  if (!reward) return;
  const key = `referral-clawback:${orderRef}`;
  const existing = await WalletTransaction.findOne({ key }).select("_id").session(session);
  if (existing) return;
  await walletService.debit({
    userId: order.user,
    amount: reward.amount,
    reason: "referral_clawback",
    orderRef,
    note: messages.wallet.referralClawback,
    key,
    allowNegative: true,
    session,
  });
};

// A referral reward still pending is cancelled by the reward service; one
// already released is clawed back when the order no longer keeps any value
// (including COD orders, whose settleRefund is a no-op).
const reconcileReferralReward = async (order, session) => {
  await referralRewardService.reconcilePendingReward(order, session);
  if (referralRewardService.orderRewardVoided(order)) {
    await clawbackReferral(order, session);
  }
};

// Paid orders (Razorpay or wallet) return money to the wallet: immediately on
// cancellation and after admin approval on returns. Each step credits only the
// newly settled share (proportional until every line is settled, then exactly
// the paid total); the cumulative target in the ledger key keeps retries safe.
const settleRefund = async (order, reason, session) => {
  if (order.paymentStatus !== "paid") return 0;
  const settled = order.items.filter((item) => ["cancelled", "returned"].includes(item.status));
  if (!settled.length) return 0;
  const target = settledShare(order, settled);
  // A fully discounted (total 0) paid order has nothing to credit; mark it
  // refunded once every line is settled so the order never looks "paid".
  if (order.total === 0) {
    if (settled.length === order.items.length) order.paymentStatus = "refunded";
    return 0;
  }
  const amount = target - (order.refundedAmount || 0);
  if (amount <= 0) return 0;
  await walletService.credit({
    userId: order.user,
    amount,
    reason,
    orderRef: order.orderRef,
    note:
      reason === "order_return_refund"
        ? messages.wallet.refundOrderReturn
        : messages.wallet.refundOrderCancel,
    key: `refund:${order.orderRef}:${target}`,
    session,
  });
  order.refundedAmount = target;
  if (order.refundedAmount >= order.total) {
    order.paymentStatus = "refunded";
    await clawbackReferral(order, session);
  }
  return amount;
};

const orderView = (order) => ({
  orderRef: order.orderRef,
  status: order.status,
  items: order.items.map((line) => ({
    productId: String(line.product?._id ?? line.product ?? ""),
    image: line.product?.images?.[0]?.url || "",
    variantId: line.variant || null,
    variantLabel: line.variantLabel || "",
    name: line.name,
    mrp: line.mrp ?? line.price,
    price: line.price,
    quantity: line.quantity,
    lineTotal: line.lineTotal,
    status: line.status,
    cancelReason: line.cancelReason || "",
    returnStatus: line.returnStatus || "none",
    returnReason: line.returnReason || "",
    returnRequestedAt: line.returnRequestedAt || null,
  })),
  address: order.address,
  discounts: order.discounts,
  subtotal: order.subtotal,
  activeSubtotal: activeSubtotal(order.items),
  totalDiscount: order.totalDiscount,
  total: order.total,
  amountDue: dueAfterDiscount(order),
  refundedAmount: order.refundedAmount || 0,
  paymentMethod: order.paymentMethod || "cod",
  paymentStatus: order.paymentStatus || "pending",
  createdAt: order.createdAt,
  statusAt: order.statusHistory?.length ? order.statusHistory[order.statusHistory.length - 1].at : order.createdAt,
});

const ORDER_STATUSES = [
  "placed",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "returned",
];

const listOrders = async (userId, { search = "", status = "", page = 1, limit = 10 } = {}) => {
  const filter = { user: userId };
  const term = String(search ?? "").trim();
  if (term) filter.orderRef = new RegExp(escapeRx(term), "i");
  if (ORDER_STATUSES.includes(status)) filter.status = status;
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate({ path: "items.product", select: "images" })
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Order.countDocuments(filter),
  ]);

  return {
    orders: orders.map(orderView),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(Math.ceil(total / limitNum), 1),
    },
  };
};

const listAllOrders = async ({
  search = "",
  status = "",
  sort = "date_desc",
  page = 1,
  limit = 10,
  return: returns = "",
} = {}) => {
  const filter = {};
  const term = String(search ?? "").trim();
  if (term) {
    const rx = new RegExp(escapeRx(term), "i");
    // Bound the related-user lookup so a huge shopper table cannot become an
    // unbounded $in; 1000 email matches is plenty for an admin search.
    const shoppers = await User.find({ email: rx }).select("_id").limit(1000);
    filter.$or = [{ orderRef: rx }, { user: { $in: shoppers.map((user) => user._id) } }];
  }
  if (status) filter.status = status;
  if (returns === "requested") filter["items.returnStatus"] = "requested";
  else if (returns === "all") {
    filter["items.returnStatus"] = { $in: ["requested", "approved", "rejected"] };
  }

  const sortMap = {
    date_desc: { createdAt: -1 },
    date_asc: { createdAt: 1 },
    total_desc: { total: -1, createdAt: -1 },
    total_asc: { total: 1, createdAt: -1 },
  };
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate({ path: "user", select: "name email" })
      .sort(sortMap[sort] || sortMap.date_desc)
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Order.countDocuments(filter),
  ]);

  return {
    orders: orders.map((order) => ({
      ...orderView(order),
      user: { name: order.user?.name || messages.order.deletedAccount, email: order.user?.email || "" },
    })),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(Math.ceil(total / limitNum), 1),
    },
  };
};

const detailView = (order) => ({
  ...orderView(order),
  razorpayPaymentId: order.razorpayPaymentId || "",
  paidAt: order.paidAt || null,
  cancelReason: order.cancelReason || "",
  statusHistory: order.statusHistory.map((entry) => ({
    status: entry.status,
    at: entry.at,
    by: entry.by || null,
  })),
});

const getOrderByRef = async (userId, orderRef) => {
  const order = await Order.findOne({ orderRef, user: userId }).populate({
    path: "items.product",
    select: "images",
  });
  if (!order) fail(messages.common.orderNotFound, NOT_FOUND);
  return detailView(order);
};

// Item lines carry no _id, so the API addresses them by their position in the
// stored order. Empty means every line.
const resolveIndexes = (order, itemIndexes) => {
  const requested =
    Array.isArray(itemIndexes) && itemIndexes.length
      ? itemIndexes
      : order.items.map((_, index) => index);
  for (const index of requested) {
    if (!Number.isInteger(index) || index < 0 || index >= order.items.length) {
      fail(messages.order.invalidItemSelection, BAD_REQUEST);
    }
  }
  return [...new Set(requested)];
};

const CANCELLABLE = ["placed"];

// Stock moves back once per line; the flag makes retries idempotent.
const restoreItemStock = async (item, session) => {
  if (item.stockRestored) return;
  item.stockRestored = true;
  await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } }, { session });
  if (item.variant) {
    await Variant.updateOne({ _id: item.variant }, { $inc: { stock: item.quantity } }, { session });
  }
};

const cancelItems = async (userId, orderRef, { itemIndexes = [], reason = "" } = {}) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({ orderRef, user: userId }).session(session);
      if (!order) fail(messages.common.orderNotFound, NOT_FOUND);
      if (!CANCELLABLE.includes(order.status)) {
        fail(messages.order.cannotCancel, CONFLICT);
      }

      const requested = resolveIndexes(order, itemIndexes);

      const cancelledReason = String(reason ?? "").trim().slice(0, 200);
      for (const index of requested) {
        const item = order.items[index];
        // Already cancelled (or restored) lines are skipped, so a repeated
        // request can never restock the same unit twice.
        if (item.status === "cancelled" || item.stockRestored) continue;
        item.status = "cancelled";
        item.cancelReason = cancelledReason;
        await restoreItemStock(item, session);
      }

      if (order.items.every((item) => item.status === "cancelled")) {
        order.status = "cancelled";
        order.cancelledAt = new Date();
        order.statusHistory.push({ status: "cancelled", at: order.cancelledAt, by: userId });
        await couponService.releaseForOrder(orderRef, session);
      }
      await settleRefund(order, "order_cancel_refund", session);
      await reconcileReferralReward(order, session);
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return getOrderByRef(userId, orderRef);
};

const MIN_RETURN_REASON = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const requestReturn = async (userId, orderRef, { itemIndexes = [], reason = "" } = {}) => {
  const text = String(reason ?? "").trim().slice(0, 500);
  if (text.length < MIN_RETURN_REASON) {
    fail(messages.order.returnReasonMin, BAD_REQUEST);
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({ orderRef, user: userId }).session(session);
      if (!order) fail(messages.common.orderNotFound, NOT_FOUND);
      if (order.status !== "delivered") fail(messages.order.returnsAfterDelivered, CONFLICT);
      const deliveredAt = order.deliveredAt || order.updatedAt || order.createdAt;
      if (deliveredAt && Date.now() - new Date(deliveredAt).getTime() > returnWindowDays() * DAY_MS) {
        fail(messages.order.returnWindowClosed, CONFLICT);
      }

      for (const index of resolveIndexes(order, itemIndexes)) {
        const item = order.items[index];
        if (item.status !== "active") fail(messages.order.onlyActiveReturn, CONFLICT);
        item.status = "return_requested";
        item.returnStatus = "requested";
        item.returnReason = text;
        item.returnRequestedAt = new Date();
      }
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return getOrderByRef(userId, orderRef);
};

const reviewReturn = async (orderRef, { itemIndexes = [], decision } = {}, adminId = null) => {
  if (!["approve", "reject"].includes(decision)) fail(messages.order.decisionInvalid, BAD_REQUEST);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({ orderRef }).session(session);
      if (!order) fail(messages.common.orderNotFound, NOT_FOUND);

      let reviewed = 0;
      for (const index of resolveIndexes(order, itemIndexes)) {
        const item = order.items[index];
        if (item.status !== "return_requested") continue;

        if (decision === "approve") {
          item.status = "returned";
          item.returnStatus = "approved";
          await restoreItemStock(item, session);
        } else {
          item.status = "active";
          item.returnStatus = "rejected";
        }
        reviewed += 1;
      }
      if (reviewed === 0) fail(messages.order.noPendingReturn, CONFLICT);

      if (order.items.every((item) => ["returned", "cancelled"].includes(item.status))) {
        order.status = "returned";
        order.statusHistory.push({ status: "returned", at: new Date(), by: adminId });
      }
      if (decision === "approve") await settleRefund(order, "order_return_refund", session);
      await reconcileReferralReward(order, session);
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return adminOrderDetail(orderRef);
};

const adminOrderDetail = async (orderRef) => {
  const order = await Order.findOne({ orderRef })
    .populate({ path: "items.product", select: "images" })
    .populate({ path: "user", select: "name email phone" });
  if (!order) fail(messages.common.orderNotFound, NOT_FOUND);
  return {
    ...detailView(order),
    user: {
      name: order.user?.name || messages.order.deletedAccount,
      email: order.user?.email || "",
      phone: order.user?.phone || "",
    },
  };
};

const STATUS_LABEL = {
  placed: "Placed",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

// Returns are driven by the return review, not by a manual status pick.
const NEXT_STATUS = {
  placed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
};

// A mis-click is undone by one step; cancelled and returned stay terminal.
const PREV_STATUS = {
  shipped: "placed",
  out_for_delivery: "shipped",
  delivered: "out_for_delivery",
};

const setStatus = async (orderRef, status, adminId, reason = "") => {
  if (!STATUS_LABEL[status]) fail(messages.order.unknownStatus, BAD_REQUEST);
  const cancelReason = String(reason ?? "").trim().slice(0, 500);
  if (status === "cancelled" && !cancelReason) {
    fail(messages.order.cancelReasonRequired, BAD_REQUEST);
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({ orderRef }).session(session);
      if (!order) fail(messages.common.orderNotFound, NOT_FOUND);

      const hasReturn = order.items.some(
        (item) =>
          item.status === "return_requested" ||
          item.status === "returned" ||
          item.returnStatus === "requested" ||
          item.returnStatus === "approved",
      );
      if (hasReturn) {
        fail(
          messages.order.invalidStatusMove(
            STATUS_LABEL[order.status] || order.status,
            STATUS_LABEL[status],
          ),
          BAD_REQUEST,
        );
      }

      const allowed = [...(NEXT_STATUS[order.status] || []), PREV_STATUS[order.status]].filter(
        Boolean,
      );
      if (!allowed.includes(status)) {
        fail(
          messages.order.invalidStatusMove(
            STATUS_LABEL[order.status] || order.status,
            STATUS_LABEL[status],
          ),
          BAD_REQUEST,
        );
      }

      if (status === "cancelled") {
        for (const item of order.items) {
          if (item.status === "cancelled") continue;
          item.status = "cancelled";
          await restoreItemStock(item, session);
        }
        order.cancelledAt = new Date();
        order.cancelReason = cancelReason;
        await couponService.releaseForOrder(orderRef, session);
        await settleRefund(order, "order_cancel_refund", session);
      }
      if (status === "delivered") {
        order.deliveredAt = new Date();
        await referralRewardService.scheduleRelease(orderRef, order.deliveredAt, session);
      }
      if (order.status === "delivered" && status !== "delivered") {
        order.deliveredAt = null;
        await referralRewardService.clearRelease(orderRef, session);
      }

      order.status = status;
      order.statusHistory.push({ status, at: new Date(), by: adminId });
      await reconcileReferralReward(order, session);
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return adminOrderDetail(orderRef);
};

module.exports = {
  listOrders,
  listAllOrders,
  getOrderByRef,
  adminOrderDetail,
  setStatus,
  cancelItems,
  requestReturn,
  reviewReturn,
};
