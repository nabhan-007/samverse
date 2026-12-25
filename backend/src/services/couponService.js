const crypto = require("crypto");
const mongoose = require("mongoose");
const Coupon = require("../models/couponModel");
const CouponUse = require("../models/couponUseModel");
const Cart = require("../models/cartModel");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const pricing = require("../utils/pricing");
const variantService = require("./variantService");
const Address = require("../models/addressModel");
const Order = require("../models/orderModel");
const { BAD_REQUEST, CONFLICT, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");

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
  categoryIds: coupon.categoryIds,
  productIds: coupon.productIds,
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
  if (await Coupon.exists({ code: data.code })) fail(messages.coupon.alreadyExists, CONFLICT);
  const coupon = await Coupon.create({ ...data, createdBy: adminId });
  return couponView(coupon);
};

const update = async (id, body) => {
  const coupon = await Coupon.findById(id);
  if (!coupon) fail(messages.common.couponNotFound, NOT_FOUND);
  const data = normalize(body);
  if (await Coupon.exists({ _id: { $ne: coupon._id }, code: data.code }))
    fail(messages.coupon.alreadyExists, CONFLICT);
  Object.assign(coupon, data);
  await coupon.save();
  return couponView(coupon);
};

const toggle = async (id) => {
  const coupon = await Coupon.findById(id);
  if (!coupon) fail(messages.common.couponNotFound, NOT_FOUND);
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
        id: line._id,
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
  if (lines.length === 0) fail(messages.coupon.cartEmpty, BAD_REQUEST);
  const oversold = lines.find((line) => line.quantity > line.stock);
  if (oversold) fail(messages.coupon.onlyLeft(oversold.name, oversold.stock), BAD_REQUEST);
  return { cart, lines, subtotal: lines.reduce((sum, line) => sum + line.lineTotal, 0) };
};

const checkCoupon = async (coupon, { subtotal, lines, address, groups, used = 0 }) => {
  const now = new Date();
  if (!coupon.isActive) throw new Error(messages.coupon.notActive(coupon.code));
  if (coupon.expiresAt && coupon.expiresAt < now) throw new Error(messages.coupon.expired(coupon.code));
  if (subtotal < coupon.minCartValue)
    throw new Error(messages.coupon.minCart(coupon.code, coupon.minCartValue));
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses)
    throw new Error(messages.coupon.usageLimit(coupon.code));
  if (coupon.maxUsesPerUser !== null && used >= coupon.maxUsesPerUser)
    throw new Error(messages.coupon.alreadyUsed(coupon.code));
  if (coupon.stackGroup && groups.has(coupon.stackGroup))
    throw new Error(messages.coupon.stackGroup(coupon.stackGroup));

  if (coupon.eligibleCities.length && (!address || !coupon.eligibleCities.includes(String(address.city || "").toLowerCase())))
    throw new Error(messages.coupon.wrongCity(coupon.code));
  if (coupon.eligibleStates.length && (!address || !coupon.eligibleStates.includes(String(address.state || "").toLowerCase())))
    throw new Error(messages.coupon.wrongState(coupon.code));

  let eligible = lines;
  if (coupon.scope === "category") {
    eligible = lines.filter((line) => coupon.categoryIds.some((id) => String(id) === String(line.category)));
  } else if (coupon.scope === "product") {
    eligible = lines.filter((line) => coupon.productIds.some((id) => String(id) === String(line.productId)));
  }
  if (eligible.length === 0) throw new Error(messages.coupon.notApplicable(coupon.code));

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

const MAX_CODES = 5;

// Every coupon in one request checks against the same cart, address and
// per-user usage, so those load once instead of once per code.
const prepare = async (userId, { addressId } = {}) => {
  const { lines, subtotal } = await cartLines(userId);
  const address = addressId
    ? await Address.findOne({ _id: addressId, userId })
    : await Address.findOne({ userId, isDefault: true }) || (await Address.findOne({ userId }).sort({ createdAt: -1 }));
  if (!address) fail(messages.coupon.addressRequired, BAD_REQUEST);
  return { lines, subtotal, address };
};

const usedCounts = async (userId, couponIds) => {
  if (!couponIds.length) return new Map();
  const rows = await CouponUse.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(userId), coupon: { $in: couponIds } } },
    { $group: { _id: "$coupon", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
};

const quote = async (userId, { addressId, codes = [] } = {}) => {
  const wanted = [...new Set((codes || []).map((c) => String(c).trim().toUpperCase()).filter(Boolean))];
  if (wanted.length > MAX_CODES) fail(messages.coupon.maxCoupons(MAX_CODES), BAD_REQUEST);

  const { lines, subtotal, address } = await prepare(userId, { addressId });
  const coupons = await Coupon.find({ code: { $in: wanted } });
  const byCode = new Map(coupons.map((coupon) => [coupon.code, coupon]));
  const used = await usedCounts(userId, coupons.map((coupon) => coupon._id));

  const groups = new Set();
  const applied = [];
  const rejected = [];
  for (const raw of wanted) {
    const coupon = byCode.get(raw);
    if (!coupon) {
      rejected.push({ code: raw, reason: messages.coupon.unknownCode });
      continue;
    }
    try {
      applied.push(
        await checkCoupon(coupon, {
          subtotal,
          lines,
          address,
          groups,
          used: used.get(String(coupon._id)) || 0,
        }),
      );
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
      address: address.address,
      city: address.city,
      state: address.state,
      pin: address.pin,
      phone: address.phone,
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
  if (result.rejected.length) fail(result.rejected[0].reason, BAD_REQUEST);

  const orderRef = `SV-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  // Stock, coupon counters, coupon-use rows, the order and the cart clear either
  // all commit or all roll back. Needs a replica set; Atlas M0 is one.
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // Claim only the quoted lines: a double submit finds nothing left to
      // pull and fails here, while a line added in another tab after the quote
      // stays in the cart instead of vanishing.
      const lineIds = result.items.map((line) => line.id);
      const clearedCart = await Cart.findOneAndUpdate(
        { user: userId, "items._id": { $in: lineIds } },
        {
          $pull: { items: { _id: { $in: lineIds } } },
          $set: {
            couponCodes: (body.codes || []).map((code) => String(code).trim().toUpperCase()),
            addressId: body.addressId || null,
          },
        },
        { returnDocument: "after", session },
      );
      if (!clearedCart) fail(messages.coupon.cartEmpty, BAD_REQUEST);

      for (const line of result.items) {
        if (line.variantId) {
          const variant = await Variant.findOneAndUpdate(
            { _id: line.variantId, stock: { $gte: line.quantity } },
            { $inc: { stock: -line.quantity } },
            { returnDocument: "after", session },
          );
          if (!variant) fail(messages.coupon.outOfStock(line.name), BAD_REQUEST);
        }

        const product = await Product.findOneAndUpdate(
          { _id: line.productId, stock: { $gte: line.quantity } },
          { $inc: { stock: -line.quantity } },
          { returnDocument: "after", session },
        );
        if (!product) fail(messages.coupon.outOfStock(line.name), BAD_REQUEST);
      }

      if (result.discounts.length) {
        await CouponUse.insertMany(
          result.discounts.map((discount) => ({
            coupon: discount.couponId,
            user: userId,
            orderRef,
          })),
          { session },
        );
      }

      for (const discount of result.discounts) {
        const coupon = await Coupon.findById(discount.couponId)
          .select("maxUses maxUsesPerUser")
          .session(session);
        if (!coupon) fail(messages.coupon.noLongerAvailable(discount.code), BAD_REQUEST);
        const filter = { _id: discount.couponId };
        if (coupon.maxUses !== null && coupon.maxUses !== undefined)
          filter.usedCount = { $lt: coupon.maxUses };
        const updated = await Coupon.findOneAndUpdate(filter, { $inc: { usedCount: 1 } }, {
          returnDocument: "after",
          session,
        });
        if (!updated) fail(messages.coupon.usageLimit(discount.code), BAD_REQUEST);

        // The quote read uses outside the transaction; recount here so two
        // concurrent checkouts cannot both pass the per-user cap. The usedCount
        // write above conflicts on the Coupon row, so the loser retries with a
        // fresh snapshot and sees the committed row.
        if (coupon.maxUsesPerUser !== null && coupon.maxUsesPerUser !== undefined) {
          const used = await CouponUse.countDocuments({
            coupon: discount.couponId,
            user: userId,
          }).session(session);
          if (used > coupon.maxUsesPerUser)
            fail(messages.coupon.alreadyUsed(discount.code), BAD_REQUEST);
        }
      }

      await Order.create(
        [
          {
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
            // shortcut: COD only until online payments land (out of scope for M18)
            paymentMethod: "cod",
            statusHistory: [{ status: "placed", at: new Date(), by: userId }],
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  return { orderRef, ...result };
};

const listApplicable = async (userId, { addressId, codes = [] } = {}) => {
  const coupons = await Coupon.find(liveFilter()).sort({ createdAt: -1 }).limit(50);
  const { lines, subtotal, address } = await prepare(userId, { addressId });
  const used = await usedCounts(userId, coupons.map((coupon) => coupon._id));
  // Codes the shopper already holds. A coupon from the same stack group cannot
  // be offered on top of them, so the panel never promises a doomed combination.
  const held = new Set((Array.isArray(codes) ? codes : []).map((code) => String(code).toUpperCase()));
  const groups = new Set(coupons.filter((coupon) => held.has(coupon.code)).map((coupon) => coupon.stackGroup));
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
    try {
      const checked = await checkCoupon(coupon, {
        subtotal,
        lines,
        address,
        groups: held.has(coupon.code)
          ? new Set([...groups].filter((group) => group !== coupon.stackGroup))
          : new Set(groups),
        used: used.get(String(coupon._id)) || 0,
      });
      applicable.push({ ...entry, discount: checked.discount, applied: held.has(coupon.code) });
    } catch (err) {
      ineligible.push({ ...entry, reason: err.message });
    }
  }
  applicable.sort((a, b) => b.discount - a.discount);
  return { applicable, ineligible };
};

// A fully cancelled order hands its coupons back, inside the same transaction
// that cancelled it. Partial cancels keep the discount they were placed with.
const releaseForOrder = async (orderRef, session) => {
  const uses = await CouponUse.find({ orderRef }).select("coupon").session(session);
  for (const use of uses) {
    await Coupon.updateOne(
      { _id: use.coupon, usedCount: { $gt: 0 } },
      { $inc: { usedCount: -1 } },
      { session },
    );
  }
  if (uses.length) await CouponUse.deleteMany({ orderRef }, { session });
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
  releaseForOrder,
};
