const mongoose = require("mongoose");
const Order = require("../models/orderModel");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const activeSubtotal = (items) =>
  items.filter((line) => line.status !== "cancelled").reduce((sum, line) => sum + line.lineTotal, 0);

// Cancelled lines leave the amount due, and a coupon can never push it below zero.
const dueAfterDiscount = (items, totalDiscount) => Math.max(activeSubtotal(items) - totalDiscount, 0);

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
  })),
  address: order.address,
  discounts: order.discounts,
  subtotal: order.subtotal,
  activeSubtotal: activeSubtotal(order.items),
  totalDiscount: order.totalDiscount,
  total: order.total,
  amountDue: dueAfterDiscount(order.items, order.totalDiscount),
  createdAt: order.createdAt,
});

const listOrders = async (userId, { search = "", page = 1, limit = 10 } = {}) => {
  const filter = { user: userId };
  const term = String(search ?? "").trim();
  if (term) filter.orderRef = new RegExp(escapeRx(term), "i");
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

const getOrderByRef = async (userId, orderRef) => {
  const order = await Order.findOne({ orderRef, user: userId }).populate({
    path: "items.product",
    select: "images",
  });
  if (!order) fail("Order not found", 404);
  return {
    ...orderView(order),
    paymentMethod: order.paymentMethod,
    statusHistory: order.statusHistory.map((entry) => ({ status: entry.status, at: entry.at })),
  };
};

const CANCELLABLE = ["placed", "packed"];

const cancelItems = async (userId, orderRef, { itemIndexes = [], reason = "" } = {}) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({ orderRef, user: userId }).session(session);
      if (!order) fail("Order not found", 404);
      if (!CANCELLABLE.includes(order.status)) {
        fail("This order can no longer be cancelled", 409);
      }

      const requested = Array.isArray(itemIndexes) && itemIndexes.length
        ? itemIndexes
        : order.items.map((_, index) => index);
      for (const index of requested) {
        if (!Number.isInteger(index) || index < 0 || index >= order.items.length) {
          fail("Invalid item selection", 400);
        }
      }

      const cancelledReason = String(reason ?? "").trim().slice(0, 200);
      for (const index of new Set(requested)) {
        const item = order.items[index];
        // Already cancelled (or restored) lines are skipped, so a repeated
        // request can never restock the same unit twice.
        if (item.status === "cancelled" || item.stockRestored) continue;
        item.status = "cancelled";
        item.cancelReason = cancelledReason;
        item.stockRestored = true;
        await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } }, { session });
        if (item.variant) {
          await Variant.updateOne({ _id: item.variant }, { $inc: { stock: item.quantity } }, { session });
        }
      }

      if (order.items.every((item) => item.status === "cancelled")) {
        order.status = "cancelled";
        order.cancelledAt = new Date();
        order.statusHistory.push({ status: "cancelled", at: order.cancelledAt, by: userId });
      }
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return getOrderByRef(userId, orderRef);
};

module.exports = { listOrders, getOrderByRef, cancelItems };
