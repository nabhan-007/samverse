const Order = require("../models/orderModel");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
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
  })),
  address: order.address,
  discounts: order.discounts,
  subtotal: order.subtotal,
  totalDiscount: order.totalDiscount,
  total: order.total,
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

module.exports = { listOrders, getOrderByRef };
