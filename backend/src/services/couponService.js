const crypto = require("crypto");
const mongoose = require("mongoose");
const Coupon = require("../models/couponModel");
const CouponUse = require("../models/couponUseModel");
const Cart = require("../models/cartModel");
const Category = require("../models/categoryModel");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const pricing = require("../utils/pricing");
const cartService = require("./cartService");
const variantService = require("./variantService");
const offerService = require("./offerService");
const walletService = require("./walletService");
const referralRewardService = require("./referralRewardService");
const Address = require("../models/addressModel");
const Order = require("../models/orderModel");
const PaymentAttempt = require("../models/paymentAttemptModel");
const { BAD_REQUEST, CONFLICT, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");
const { parseExpiresAt } = require("../validators/couponValidator");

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

const normalize = (body) => ({
  code: String(body.code).trim().toUpperCase(),
  description: String(body.description ?? "").trim(),
  type: body.type,
  value: Number(body.value),
  maxDiscount:
    body.maxDiscount === "" || body.maxDiscount === undefined || body.maxDiscount === null
      ? null
      : Number(body.maxDiscount),
  minCartValue: Number(body.minCartValue) || 0,
  expiresAt: parseExpiresAt(body.expiresAt),
  maxUses:
    body.maxUses === "" || body.maxUses === undefined || body.maxUses === null
      ? null
      : Number(body.maxUses),
  maxUsesPerUser:
    body.maxUsesPerUser === "" || body.maxUsesPerUser === undefined || body.maxUsesPerUser === null
      ? null
      : Number(body.maxUsesPerUser),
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

// Used coupons stay for order history: disable them instead of deleting.
const remove = async (id) => {
  if (!mongoose.isValidObjectId(id)) fail(messages.common.invalidId, BAD_REQUEST);
  if (await CouponUse.exists({ coupon: id })) fail(messages.coupon.usedCannotDelete, CONFLICT);
  const deleted = await Coupon.findOneAndDelete({ _id: id, usedCount: 0 });
  if (deleted) return { _id: String(deleted._id) };
  if (await Coupon.exists({ _id: id })) fail(messages.coupon.usedCannotDelete, CONFLICT);
  fail(messages.common.couponNotFound, NOT_FOUND);
};

const lineName = (product, variant) => {
  const label = variant ? variantService.labelOf(variant) : "";
  return label ? `${product.name} (${label})` : product.name;
};

const categoryIsActive = (category) =>
  Boolean(category && typeof category === "object" && category.status === "active");

const checkSellable = ({ product, variant, category, quantity, name }) => {
  if (!product) fail(messages.cart.productNotAvailable, BAD_REQUEST);
  const inactive =
    product.status !== "active" ||
    product.mergedInto ||
    !categoryIsActive(category) ||
    (variant && variant.status !== "active");
  if (inactive) fail(messages.coupon.unavailable(name), BAD_REQUEST);
  cartService.parseQuantity(quantity);
  const stock = variant ? variant.stock : product.stock;
  if (quantity > stock) fail(messages.coupon.onlyLeft(name, stock), BAD_REQUEST);
};

const cartLines = async (userId, { strict = false } = {}) => {
  const cart = await Cart.findOne({ user: userId })
    .populate({
      path: "items.product",
      select: "name images price mrp stock status category brand discount mergedInto codEligible",
      populate: { path: "category", select: "status" },
    })
    .populate({
      path: "items.variant",
      select: "price mrp stock status attributes isDefault",
    });
  const offers = await offerService.context();
  const rawItems = cart?.items || [];
  if (strict) {
    for (const line of rawItems) {
      const variant = line.variant;
      const name = line.product ? lineName(line.product, variant) : messages.cart.productNotAvailable;
      checkSellable({
        product: line.product,
        variant,
        category: line.product?.category,
        quantity: line.quantity,
        name,
      });
    }
  }
  const lines = rawItems
    .filter(
      (line) =>
        line.product &&
        line.product.status === "active" &&
        !line.product.mergedInto &&
        categoryIsActive(line.product.category) &&
        (!line.variant || line.variant.status === "active"),
    )
    .map((line) => {
      const variant = line.variant;
      const price = pricing.bestOffer(
        variant?.price ?? line.product.price,
        offers.discountsFor(line.product),
        offers.now,
      ).price;
      const name = lineName(line.product, variant);
      return {
        id: line._id,
        productId: line.product._id,
        variantId: variant?._id || null,
        variantLabel: variant ? variantService.labelOf(variant) : "",
        name,
        category: line.product.category?._id || line.product.category,
        brand: String(line.product.brand || "").trim() || null,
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
  if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses)
    throw new Error(messages.coupon.usageLimit(coupon.code));
  if (coupon.maxUsesPerUser != null && used >= coupon.maxUsesPerUser)
    throw new Error(messages.coupon.alreadyUsed(coupon.code));
  if (coupon.stackGroup && groups.has(coupon.stackGroup))
    throw new Error(messages.coupon.stackGroup(coupon.stackGroup));

  if (coupon.eligibleCities.length && (!address || !coupon.eligibleCities.includes(String(address.city || "").trim().toLowerCase())))
    throw new Error(messages.coupon.wrongCity(coupon.code));
  if (coupon.eligibleStates.length && (!address || !coupon.eligibleStates.includes(String(address.state || "").trim().toLowerCase())))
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
  if (coupon.maxDiscount !== null && coupon.maxDiscount !== undefined)
    discount = Math.min(discount, coupon.maxDiscount);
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

// Every coupon in one request checks against the same cart, address and
// per-user usage, so those load once instead of once per code.
const prepare = async (userId, { addressId, strict = false } = {}) => {
  const { lines, subtotal } = await cartLines(userId, { strict });
  const address = addressId
    ? await Address.findOne({ _id: addressId, userId })
    : await Address.findOne({ userId, isDefault: true }) || (await Address.findOne({ userId }).sort({ createdAt: -1 }));
  if (!address) fail(messages.coupon.addressRequired, BAD_REQUEST);
  return { lines, subtotal, address };
};

const usedCounts = async (userId, couponIds, session = null) => {
  if (!couponIds.length) return new Map();
  const query = CouponUse.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(userId), coupon: { $in: couponIds } } },
    { $group: { _id: "$coupon", count: { $sum: 1 } } },
  ]);
  if (session) query.session(session);
  const rows = await query;
  return new Map(rows.map((row) => [String(row._id), row.count]));
};

// Coupon rows must add up to the capped discount even when the raw coupon
// values exceed the subtotal: each row takes only what is still left.
const allocateDiscounts = (applied, subtotal) => {
  let remaining = subtotal;
  return applied.map((item) => {
    const discount = Math.min(Math.max(item.discount, 0), remaining);
    remaining -= discount;
    return { ...item, discount };
  });
};

const computeQuote = async (userId, { addressId, codes = [] } = {}) => {
  if (codes !== undefined && !Array.isArray(codes))
    fail(messages.validation.codesInvalid, BAD_REQUEST);
  const wanted = [...new Set(codes.map((c) => String(c).trim().toUpperCase()).filter(Boolean))];
  // Coupons never stack: one per order.
  if (wanted.length > 1) fail(messages.coupon.oneOnly, BAD_REQUEST);

  const { lines, subtotal, address } = await prepare(userId, { addressId, strict: true });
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

  const allocated = allocateDiscounts(applied, subtotal);
  const totalDiscount = allocated.reduce((sum, item) => sum + item.discount, 0);
  return {
    applied: allocated,
    response: {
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
      // Zero-allocation coupons are still consumed by checkout, just not
      // shown as a deduction row.
      discounts: allocated.filter((item) => item.discount > 0),
      rejected,
      totalDiscount,
      total: subtotal - totalDiscount,
    },
  };
};

const quote = async (userId, body = {}) => (await computeQuote(userId, body)).response;

const checkoutChanged = () => fail(messages.coupon.cartChanged, CONFLICT);

// Everything the quote promised is checked again inside the transaction before
// any row is written, so a price, coupon, address or cart change cannot be
// charged at a stale total.
const freshCheckoutState = async (userId, body, result, applied, session, paymentMethod) => {
  const cart = await Cart.findOne({ user: userId }).session(session);
  if (!cart) checkoutChanged();
  const storedItems = cart.items || [];
  const lines = [];
  const offers = await offerService.context(new Date(), session);

  for (const quoted of result.items) {
    const stored = storedItems.find((item) => String(item._id) === String(quoted.id));
    if (!stored || stored.quantity !== quoted.quantity) checkoutChanged();

    const product = await Product.findById(stored.product).session(session);
    const variant = stored.variant
      ? await Variant.findById(stored.variant).session(session)
      : null;
    if (!product || (stored.variant && !variant)) checkoutChanged();

    const category = await Category.findById(product.category).select("status").session(session);
    const name = lineName(product, variant);
    try {
      checkSellable({ product, variant, category, quantity: stored.quantity, name });
    } catch {
      checkoutChanged();
    }
    if (paymentMethod === "cod" && product.codEligible === false)
      fail(messages.coupon.codUnavailable(name), BAD_REQUEST);

    const originalPrice = Number(variant?.price ?? product.price) || 0;
    const price = pricing.bestOffer(
      variant?.price ?? product.price,
      offers.discountsFor(product),
      offers.now,
    ).price;
    const line = {
      id: stored._id,
      productId: product._id,
      variantId: variant?._id || null,
      variantLabel: variant ? variantService.labelOf(variant) : "",
      name,
      category: product.category?._id || product.category,
      brand: String(product.brand || "").trim() || null,
      mrp: variant?.mrp ?? product.mrp,
      originalPrice,
      price,
      stock: variant?.stock ?? product.stock,
      quantity: stored.quantity,
      lineTotal: price * stored.quantity,
    };
    if (
      String(line.productId) !== String(quoted.productId) ||
      String(line.variantId || "") !== String(quoted.variantId || "") ||
      String(line.category) !== String(quoted.category) ||
      line.quantity !== quoted.quantity ||
      line.price !== quoted.price ||
      line.lineTotal !== quoted.lineTotal ||
      line.mrp !== quoted.mrp ||
      line.name !== quoted.name ||
      String(line.variantLabel || "") !== String(quoted.variantLabel || "")
    )
      checkoutChanged();
    lines.push(line);
  }

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  if (subtotal !== result.subtotal) checkoutChanged();

  const address = body?.addressId
    ? await Address.findOne({ _id: body.addressId, userId }).session(session)
    : (await Address.findOne({ userId, isDefault: true }).session(session)) ||
      (await Address.findOne({ userId }).sort({ createdAt: -1 }).session(session));
  if (!address || String(address._id) !== String(result.address.id)) checkoutChanged();
  for (const key of ["name", "address", "city", "state", "pin", "phone"]) {
    if (String(address[key] ?? "") !== String(result.address[key] ?? "")) checkoutChanged();
  }

  const couponIds = applied.map((item) => item.couponId);
  const coupons = couponIds.length
    ? await Coupon.find({ _id: { $in: couponIds } }).session(session)
    : [];
  const byId = new Map(coupons.map((coupon) => [String(coupon._id), coupon]));
  const used = await usedCounts(userId, couponIds, session);
  const groups = new Set();
  const raw = [];
  try {
    for (const item of applied) {
      const coupon = byId.get(String(item.couponId));
      if (!coupon) checkoutChanged();
      raw.push(
        await checkCoupon(coupon, {
          subtotal,
          lines,
          address,
          groups,
          used: used.get(String(coupon._id)) || 0,
        }),
      );
    }
  } catch {
    checkoutChanged();
  }

  const allocated = allocateDiscounts(raw, subtotal);
  const totalDiscount = allocated.reduce((sum, item) => sum + item.discount, 0);
  const total = subtotal - totalDiscount;
  if (
    allocated.length !== applied.length ||
    allocated.some(
      (item, index) =>
        String(item.couponId) !== String(applied[index].couponId) ||
        item.code !== applied[index].code ||
        item.discount !== applied[index].discount,
    ) ||
    totalDiscount !== result.totalDiscount ||
    total !== result.total
  )
    checkoutChanged();

  return { cart, lines, subtotal, totalDiscount, total, allocated };
};

// payment is internal only: the public checkout route never forwards a
// client-supplied payment status, so a shopper cannot mark an order paid.
const checkout = async (userId, body, payment = {}) => {
  // Lazy release so a shopper paying from the wallet sees every due referral
  // reward before the quote and debit are computed. Scoped to this shopper so
  // one account never waits on another account's pending rows.
  await referralRewardService.releaseDueReferralRewards(new Date(), { userId });
  const { response: result, applied } = await computeQuote(userId, body);
  if (result.rejected.length) fail(result.rejected[0].reason, BAD_REQUEST);
  if (
    payment.expectedTotal !== undefined &&
    payment.expectedTotal !== null &&
    result.total !== payment.expectedTotal
  ) {
    checkoutChanged();
  }

  const orderRef =
    payment.orderRef || `SV-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  // Stock, coupon counters, coupon-use rows, the order and the cart clear either
  // all commit or all roll back. Needs a replica set; Atlas M0 is one.
  const paymentMethod = payment.paymentMethod || "cod";
  let walletBalance;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const fresh = await freshCheckoutState(
        userId,
        body,
        result,
        applied,
        session,
        paymentMethod,
      );
      const { cart, lines, subtotal, totalDiscount, total, allocated } = fresh;

      // Wallet debit happens here so a single transaction covers the balance,
      // ledger row, stock, coupons and the order.
      if (payment.debitWallet && total > 0) {
        walletBalance = await walletService.debit({
          userId,
          amount: total,
          reason: "order_payment",
          orderRef,
          note: messages.wallet.orderPayment,
          key: `pay:${orderRef}`,
          session,
        });
      }

      // Consume every applied coupon, even one whose allocated row is zero.
      if (allocated.length) {
        await CouponUse.insertMany(
          allocated.map((discount) => ({
            coupon: discount.couponId,
            user: userId,
            orderRef,
          })),
          { session },
        );
      }

      for (const discount of allocated) {
        const coupon = await Coupon.findById(discount.couponId)
          .select("maxUses maxUsesPerUser")
          .session(session);
        if (!coupon) checkoutChanged();
        const filter = { _id: discount.couponId };
        if (coupon.maxUses !== null && coupon.maxUses !== undefined)
          filter.usedCount = { $lt: coupon.maxUses };
        const updated = await Coupon.findOneAndUpdate(filter, { $inc: { usedCount: 1 } }, {
          returnDocument: "after",
          session,
        });
        if (!updated) checkoutChanged();

        if (coupon.maxUsesPerUser !== null && coupon.maxUsesPerUser !== undefined) {
          const used = await CouponUse.countDocuments({
            coupon: discount.couponId,
            user: userId,
          }).session(session);
          if (used > coupon.maxUsesPerUser) checkoutChanged();
        }
      }

      // Claim only the quoted lines: a line added in another tab after the
      // quote stays in the cart.
      const lineIds = lines.map((line) => line.id);
      const clearedCart = await Cart.findOneAndUpdate(
        { _id: cart._id, user: userId },
        {
          $pull: { items: { _id: { $in: lineIds } } },
          $set: {
            couponCodes: [],
            addressId: body?.addressId || null,
          },
          $inc: { __v: 1 },
        },
        { returnDocument: "after", session },
      );
      if (!clearedCart) checkoutChanged();

      for (const line of lines) {
        const product = await Product.findById(line.productId).session(session);
        const variant = line.variantId
          ? await Variant.findById(line.variantId).session(session)
          : null;
        if (line.variantId && !variant) checkoutChanged();
        const category = product
          ? await Category.findById(product.category).select("status").session(session)
          : null;
        try {
          checkSellable({
            product,
            variant,
            category,
            quantity: line.quantity,
            name: line.name,
          });
        } catch {
          checkoutChanged();
        }

        if (line.variantId) {
          const updatedVariant = await Variant.findOneAndUpdate(
            { _id: line.variantId, status: "active", stock: { $gte: line.quantity } },
            { $inc: { stock: -line.quantity } },
            { returnDocument: "after", session },
          );
          if (!updatedVariant) checkoutChanged();
        }

        const updatedProduct = await Product.findOneAndUpdate(
          {
            _id: line.productId,
            status: "active",
            mergedInto: null,
            ...(paymentMethod === "cod" ? { codEligible: { $ne: false } } : {}),
            stock: { $gte: line.quantity },
          },
          { $inc: { stock: -line.quantity } },
          { returnDocument: "after", session },
        );
        if (!updatedProduct) checkoutChanged();
      }

      await Order.create(
        [
          {
            orderRef,
            user: userId,
            items: lines.map((line) => ({
              product: line.productId,
              variant: line.variantId,
              variantLabel: line.variantLabel,
              name: line.name,
              category: line.category || null,
              brand: line.brand || null,
              mrp: line.mrp ?? line.price,
              originalPrice: line.originalPrice ?? line.price,
              price: line.price,
              quantity: line.quantity,
              lineTotal: line.lineTotal,
            })),
            address: result.address,
            discounts: allocated
              .filter((item) => item.discount > 0)
              .map((d) => ({ code: d.code, discount: d.discount })),
            subtotal,
            totalDiscount,
            total,
            paymentMethod: payment.paymentMethod || "cod",
            paymentStatus: payment.paymentStatus || "pending",
            razorpayOrderId: payment.razorpayOrderId || "",
            razorpayPaymentId: payment.razorpayPaymentId || "",
            paidAt: payment.paidAt || null,
            statusHistory: [{ status: "placed", at: new Date(), by: userId }],
          },
        ],
        { session },
      );

      // A referred user is promised one reward on the first order with a
      // positive total (COD included); it is credited only after delivery and
      // the return window.
      if (total > 0) {
        await referralRewardService.createPendingReward(userId, { session, orderRef });
      }

      // The gateway payment and the order commit together, so a retry can
      // never see a paid attempt without its order (or the reverse).
      if (payment.attemptId) {
        const marked = await PaymentAttempt.findOneAndUpdate(
          {
            _id: payment.attemptId,
            status: "processing",
            razorpayPaymentId: payment.razorpayPaymentId,
            processingAt: payment.processingAt,
          },
          {
            $set: {
              status: "paid",
              paidAt: payment.paidAt,
              failureReason: "",
              processingAt: null,
            },
          },
          { session },
        );
        if (!marked) throw new Error("Payment attempt is no longer in progress");
      }
    });
  } finally {
    await session.endSession();
  }

  return {
    orderRef,
    ...result,
    ...(walletBalance !== undefined ? { walletBalance } : {}),
  };
};

const listApplicable = async (userId, { addressId, codes = [] } = {}) => {
  if (codes !== undefined && !Array.isArray(codes))
    fail(messages.validation.codesInvalid, BAD_REQUEST);
  const coupons = await Coupon.find(liveFilter()).sort({ createdAt: -1 }).limit(50);
  const { lines, subtotal, address } = await prepare(userId, { addressId });
  const used = await usedCounts(userId, coupons.map((coupon) => coupon._id));
  // Only one coupon applies at a time, so every eligible coupon stays on offer:
  // picking another one replaces the held code.
  const held = new Set(codes.slice(0, 1).map((code) => String(code).toUpperCase()));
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
        groups: new Set(),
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
  remove,
  computeQuote,
  quote,
  checkout,
  listApplicable,
  releaseForOrder,
};
