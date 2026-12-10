const crypto = require("crypto");
const Coupon = require("../models/couponModel");
const CouponUse = require("../models/couponUseModel");
const Cart = require("../models/cartModel");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const pricing = require("../utils/pricing");
const variantService = require("./variantService");
const Address = require("../models/addressModel");
const Order = require("../models/orderModel");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const couponView = (coupon) => ({
  _id: coupon._id,
  code: coupon.code,
  description: coupon.description,
  type: coupon.type,
  value: coupon.value,
  maxDiscount: coupon.maxDiscount,
  minCartValue: coupon.minCartValue,
  expiresAt: coupon.expiresAt,
  maxUses: coupon.maxUses,
  maxUsesPerUser: coupon.maxUsesPerUser,
  usedCount: coupon.usedCount,
  scope: coupon.scope,
  categoryIds: coupon.categoryIds,
  productIds: coupon.productIds,
  eligibleCities: coupon.eligibleCities,
  eligibleStates: coupon.eligibleStates,
  stackGroup: coupon.stackGroup,
  isActive: coupon.isActive,
  createdAt: coupon.createdAt,
});

const liveCouponView = (coupon) => ({
  code: coupon.code,
  description: coupon.description,
  type: coupon.type,
  value: coupon.value,
  maxDiscount: coupon.maxDiscount,
  minCartValue: coupon.minCartValue,
  expiresAt: coupon.expiresAt,
  scope: coupon.scope,
});

const liveFilter = () => ({
  isActive: true,
  $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
});

const listForAdmin = async ({ search = "", page = 1, limit = 10 } = {}) => {
  const filter = {};
  const term = String(search ?? "").trim();
  if (term) filter.code = new RegExp(escapeRx(term.toUpperCase()), "i");
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [coupons, total] = await Promise.all([
    Coupon.find(filter).sort({ createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum),
    Coupon.countDocuments(filter),
  ]);
  return {
    coupons: coupons.map(couponView),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};

const listLive = async () => {
  const coupons = await Coupon.find(liveFilter()).sort({ createdAt: -1 }).limit(50);
  return { coupons: coupons.map(liveCouponView) };
};

const toDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const normalize = (body) => ({
  code: String(body.code).trim().toUpperCase(),
  description: String(body.description ?? "").trim(),
  type: body.type,
  value: Number(body.value),
  maxDiscount: body.maxDiscount === "" || body.maxDiscount === undefined ? null : Number(body.maxDiscount),
  minCartValue: Number(body.minCartValue) || 0,
  expiresAt: toDate(body.expiresAt),
  maxUses: body.maxUses === "" || body.maxUses === undefined ? null : Number(body.maxUses),
  maxUsesPerUser: body.maxUsesPerUser === "" || body.maxUsesPerUser === undefined ? null : Number(body.maxUsesPerUser),
  scope: body.scope || "all",
  categoryIds: Array.isArray(body.categoryIds) ? body.categoryIds : [],
  productIds: Array.isArray(body.productIds) ? body.productIds : [],
  eligibleCities: (Array.isArray(body.eligibleCities)
    ? body.eligibleCities
    : String(body.eligibleCities || "").split(","))
    .map((c) => String(c).trim().toLowerCase()).filter(Boolean),
  eligibleStates: (Array.isArray(body.eligibleStates)
    ? body.eligibleStates
    : String(body.eligibleStates || "").split(","))
    .map((s) => String(s).trim().toLowerCase()).filter(Boolean),
  stackGroup: body.stackGroup || "catalog",
  isActive: body.isActive !== false,
});

const create = async (body, adminId) => {
  const data = normalize(body);
  if (await Coupon.exists({ code: data.code })) fail("That code already exists", 409);
  const coupon = await Coupon.create({ ...data, createdBy: adminId });
  return couponView(coupon);
};

const update = async (id, body) => {
  const coupon = await Coupon.findById(id);
  if (!coupon) fail("Coupon not found", 404);
  const data = normalize(body);
  if (await Coupon.exists({ _id: { $ne: coupon._id }, code: data.code }))
    fail("That code already exists", 409);
  Object.assign(coupon, data);
  await coupon.save();
  return couponView(coupon);
};

const toggle = async (id) => {
  const coupon = await Coupon.findById(id);
  if (!coupon) fail("Coupon not found", 404);
  coupon.isActive = !coupon.isActive;
  await coupon.save();
  return couponView(coupon);
};

const cartLines = async (userId) => {
  const cart = await Cart.findOne({ user: userId })
    .populate({
      path: "items.product",
      select: "name images price mrp stock status category discount",
    })
    .populate({
      path: "items.variant",
      select: "price mrp stock status attributes isDefault",
    });
  const lines = (cart?.items || [])
    .filter(
      (line) =>
        line.product &&
        line.product.status === "active" &&
        (!line.variant || line.variant.status === "active"),
    )
    .map((line) => {
      const variant = line.variant;
      const price = pricing.effectivePrice(
        variant?.price ?? line.product.price,
        line.product.discount,
      );
      const label = variant ? variantService.labelOf(variant) : "";
      return {
        productId: line.product._id,
        variantId: variant?._id || null,
        variantLabel: label,
        name: label ? `${line.product.name} (${label})` : line.product.name,
        category: line.product.category,
        mrp: variant?.mrp ?? line.product.mrp,
        price,
        stock: variant?.stock ?? line.product.stock,
        quantity: line.quantity,
        lineTotal: price * line.quantity,
      };
    });
  if (lines.length === 0) fail("Your cart is empty", 400);
  const oversold = lines.find((line) => line.quantity > line.stock);
  if (oversold) fail(`${oversold.name} has only ${oversold.stock} left`, 400);
  return { cart, lines, subtotal: lines.reduce((sum, line) => sum + line.lineTotal, 0) };
};

const checkCoupon = async (coupon, { subtotal, lines, address, userId, groups }) => {
  const now = new Date();
  if (!coupon.isActive) throw new Error(`${coupon.code} is not active`);
  if (coupon.expiresAt && coupon.expiresAt < now) throw new Error(`${coupon.code} has expired`);
  if (subtotal < coupon.minCartValue)
    throw new Error(`${coupon.code} needs a minimum cart of ₹${coupon.minCartValue}`);
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses)
    throw new Error(`${coupon.code} has reached its usage limit`);
  if (coupon.maxUsesPerUser !== null) {
    const used = await CouponUse.countDocuments({ coupon: coupon._id, user: userId });
    if (used >= coupon.maxUsesPerUser)
      throw new Error(`You have already used ${coupon.code}`);
  }
  if (coupon.stackGroup && groups.has(coupon.stackGroup))
    throw new Error(`Only one ${coupon.stackGroup} coupon can be applied`);

  if (coupon.eligibleCities.length && (!address || !coupon.eligibleCities.includes(String(address.city || "").toLowerCase())))
    throw new Error(`${coupon.code} is not valid for this delivery city`);
  if (coupon.eligibleStates.length && (!address || !coupon.eligibleStates.includes(String(address.state || "").toLowerCase())))
    throw new Error(`${coupon.code} is not valid for this delivery state`);

  let eligible = lines;
  if (coupon.scope === "category") {
    eligible = lines.filter((line) => coupon.categoryIds.some((id) => String(id) === String(line.category)));
  } else if (coupon.scope === "product") {
    eligible = lines.filter((line) => coupon.productIds.some((id) => String(id) === String(line.productId)));
  }
  if (eligible.length === 0) throw new Error(`${coupon.code} does not apply to your cart`);

  const base = eligible.reduce((sum, line) => sum + line.lineTotal, 0);
  let discount = coupon.type === "percent" ? (base * coupon.value) / 100 : coupon.value;
  if (coupon.maxDiscount !== null) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(Math.round(discount), base);

  groups.add(coupon.stackGroup);
  return {
    code: coupon.code,
    description: coupon.description,
    type: coupon.type,
    group: coupon.stackGroup,
    discount,
    couponId: coupon._id,
  };
};

const quote = async (userId, { addressId, codes = [] } = {}) => {
  const { lines, subtotal } = await cartLines(userId);
  const address = addressId
    ? await Address.findOne({ _id: addressId, userId })
    : await Address.findOne({ userId, isDefault: true }) || (await Address.findOne({ userId }).sort({ createdAt: -1 }));
  if (!address) fail("Add a delivery address before applying coupons", 400);

  const groups = new Set();
  const applied = [];
  const rejected = [];
  for (const raw of [...new Set((codes || []).map((c) => String(c).trim().toUpperCase()).filter(Boolean))]) {
    const coupon = await Coupon.findOne({ code: raw });
    if (!coupon) {
      rejected.push({ code: raw, reason: "Unknown code" });
      continue;
    }
    try {
      applied.push(await checkCoupon(coupon, { subtotal, lines, address, userId, groups }));
    } catch (err) {
      rejected.push({ code: raw, reason: err.message });
    }
  }

  const totalDiscount = Math.min(applied.reduce((sum, item) => sum + item.discount, 0), subtotal);
  return {
    items: lines,
    address: {
      id: address._id,
      name: address.name,
      city: address.city,
      state: address.state,
      pin: address.pin,
    },
    subtotal,
    discounts: applied,
    rejected,
    totalDiscount,
    total: subtotal - totalDiscount,
  };
};

const checkout = async (userId, body) => {
  const result = await quote(userId, body);
  if (result.rejected.length) fail(result.rejected[0].reason, 400);

  const orderRef = `SV-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const reservedLines = [];
  const incrementedCouponIds = [];

  try {
    for (const line of result.items) {
      if (line.variantId) {
        const variant = await Variant.findOneAndUpdate(
          { _id: line.variantId, stock: { $gte: line.quantity } },
          { $inc: { stock: -line.quantity } },
          { returnDocument: "after" },
        );
        if (!variant) fail(`${line.name} is out of stock`, 400);
        const product = await Product.findOneAndUpdate(
          { _id: line.productId, stock: { $gte: line.quantity } },
          { $inc: { stock: -line.quantity } },
          { returnDocument: "after" },
        );
        if (!product) {
          await Variant.findByIdAndUpdate(line.variantId, { $inc: { stock: line.quantity } });
          fail(`${line.name} is out of stock`, 400);
        }
        reservedLines.push(line);
        continue;
      }

      const updated = await Product.findOneAndUpdate(
        { _id: line.productId, stock: { $gte: line.quantity } },
        { $inc: { stock: -line.quantity } },
        { returnDocument: "after" },
      );
      if (!updated) fail(`${line.name} is out of stock`, 400);
      reservedLines.push(line);
    }

    if (result.discounts.length) {
      await CouponUse.insertMany(
        result.discounts.map((discount) => ({
          coupon: discount.couponId,
          user: userId,
          orderRef,
        })),
      );
    }

    for (const discount of result.discounts) {
      const coupon = await Coupon.findById(discount.couponId).select("maxUses");
      if (!coupon) fail(`${discount.code} is no longer available`, 400);
      const filter = { _id: discount.couponId };
      if (coupon.maxUses !== null && coupon.maxUses !== undefined)
        filter.usedCount = { $lt: coupon.maxUses };
      const updated = await Coupon.findOneAndUpdate(filter, { $inc: { usedCount: 1 } }, { returnDocument: "after" });
      if (!updated) fail(`${discount.code} has reached its usage limit`, 400);
      incrementedCouponIds.push(discount.couponId);
    }

    const clearedCart = await Cart.findOneAndUpdate(
      { user: userId },
      {
        $set: {
          items: [],
          couponCodes: (body.codes || []).map((code) => String(code).trim().toUpperCase()),
          addressId: body.addressId || null,
        },
      },
      { returnDocument: "after" },
    );
    if (!clearedCart) fail("Your cart is empty", 400);

    await Order.create({
      orderRef,
      user: userId,
      items: result.items.map((line) => ({
        product: line.productId,
        variant: line.variantId,
        variantLabel: line.variantLabel,
        name: line.name,
        mrp: line.mrp ?? line.price,
        price: line.price,
        quantity: line.quantity,
        lineTotal: line.lineTotal,
      })),
      address: result.address,
      discounts: result.discounts.map((d) => ({ code: d.code, discount: d.discount })),
      subtotal: result.subtotal,
      totalDiscount: result.totalDiscount,
      total: result.total,
    });

    return { orderRef, ...result };
  } catch (error) {
    if (result.discounts.length) {
      await CouponUse.deleteMany({ orderRef }).catch(() => {});
    }
    for (const couponId of [...incrementedCouponIds].reverse()) {
      await Coupon.findByIdAndUpdate(couponId, { $inc: { usedCount: -1 } }).catch(() => {});
    }
    for (const line of [...reservedLines].reverse()) {
      if (line.variantId) {
        await Variant.findByIdAndUpdate(line.variantId, {
          $inc: { stock: line.quantity },
        }).catch(() => {});
      }
      await Product.findByIdAndUpdate(line.productId, { $inc: { stock: line.quantity } }).catch(() => {});
    }
    throw error;
  }
};

const listApplicable = async (userId, { addressId } = {}) => {
  const coupons = await Coupon.find(liveFilter()).sort({ createdAt: -1 }).limit(50);
  const applicable = [];
  const ineligible = [];
  for (const coupon of coupons) {
    const entry = {
      code: coupon.code,
      description: coupon.description,
      type: coupon.type,
      value: coupon.value,
      maxDiscount: coupon.maxDiscount,
      minCartValue: coupon.minCartValue,
      expiresAt: coupon.expiresAt,
      scope: coupon.scope,
      stackGroup: coupon.stackGroup,
    };
    const result = await quote(userId, { addressId, codes: [coupon.code] });
    const applied = result.discounts.find((d) => d.code === coupon.code);
    if (applied) applicable.push({ ...entry, discount: applied.discount });
    else ineligible.push({ ...entry, reason: result.rejected.find((r) => r.code === coupon.code)?.reason || "Not applicable" });
  }
  applicable.sort((a, b) => b.discount - a.discount);
  return { applicable, ineligible };
};

const orderView = (order) => ({
  orderRef: order.orderRef,
  items: order.items.map((line) => ({
    productId: line.product,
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

const getOrderByRef = async (userId, orderRef) => {
  const order = await Order.findOne({ orderRef, user: userId });
  if (!order) fail("Order not found", 404);
  return orderView(order);
};

module.exports = {
  listForAdmin,
  listLive,
  create,
  update,
  toggle,
  quote,
  checkout,
  listApplicable,
  getOrderByRef,
};
