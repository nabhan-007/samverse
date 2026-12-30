const mongoose = require("mongoose");
const Cart = require("../models/cartModel");
const User = require("../models/userModel");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const pricing = require("../utils/pricing");
const variantService = require("./variantService");
const offerService = require("./offerService");
const { BAD_REQUEST, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const MAX_QTY = 10;
const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_WRITE_RETRIES = 50;

const fail = (message, status, code) => {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  throw error;
};

// One quantity rule for adds, updates, merges and restored lines.
const parseQuantity = (value) => {
  const quantity = Number(value);
  if (typeof value === "boolean" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY)
    fail(messages.cart.invalidQuantity, BAD_REQUEST);
  return quantity;
};

const keyFor = (userId, sessionId) => {
  if (userId) return { user: userId };
  if (!sessionId) fail(messages.cart.sessionMissing, BAD_REQUEST);
  return { sessionId: String(sessionId) };
};

const findCart = (userId, sessionId) =>
  Cart.findOne(keyFor(userId, sessionId))
    .populate({
      path: "items.product",
      select: "name slug images price mrp stock status discount mergedInto category codEligible",
      populate: { path: "category", select: "status" },
    })
    .populate({
      path: "items.variant",
      select: "price mrp stock status attributes isDefault images",
    });

// A single atomic upsert means two first requests for the same new cart cannot
// race a find-then-create into a duplicate-key 500. The unique indexes still
// decide the winner; the loser of an insert race reads the winner's cart.
const ensureCart = async (userId, sessionId) => {
  const key = keyFor(userId, sessionId);
  const insert = {
    ...key,
    items: [],
    expiresAt: userId ? null : new Date(Date.now() + GUEST_TTL_MS),
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const cart = await Cart.findOneAndUpdate(
        key,
        { $setOnInsert: insert },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
      );
      if (cart) return cart;
    } catch (err) {
      if (err?.code !== 11000) throw err;
      const existing = await Cart.findOne(key);
      if (existing) return existing;
    }
  }

  const existing = await Cart.findOne(key);
  if (existing) return existing;
  return Cart.create(insert);
};

// Every guest write pushes the expiry out, so an active shopper never loses
// the cart mid-session.
const stampExpiry = (cart, userId) => {
  if (!userId) cart.expiresAt = new Date(Date.now() + GUEST_TTL_MS);
};

const itemVariantId = (item) => (item.variant?._id ? String(item.variant._id) : String(item.variant || ""));

const sameLine = (item, productId, variantId) =>
  String(item.product?._id || item.product) === String(productId) &&
  itemVariantId(item) === String(variantId || "");

const findLine = (cart, productId, variantId) => {
  if (variantId) return cart.items.find((item) => sameLine(item, productId, variantId));
  const matches = cart.items.filter(
    (item) => String(item.product?._id || item.product) === String(productId),
  );
  if (matches.length > 1) {
    const legacy = matches.find((item) => !item.variant);
    if (legacy) return legacy;
    fail(messages.cart.chooseOption, BAD_REQUEST);
  }
  return matches[0];
};

// Old carts carry lines saved before options existed (variant: null). The UI
// sends the default option's id for those lines, so match them as the default.
const findVariantLine = async (cart, productId, variantId) => {
  const items = cart.items.filter(
    (item) => String(item.product?._id || item.product) === String(productId),
  );
  const exact = items.find((item) => itemVariantId(item) === String(variantId));
  if (exact) return { item: exact, variant: null };
  const legacy = items.find((item) => !item.variant);
  if (!legacy) return null;
  const variant = await variantService.resolve(productId, variantId).catch(() => null);
  if (!variant || !variant.isDefault || String(variant._id) !== String(variantId)) return null;
  return { item: legacy, variant };
};

const cartView = (cart, offers) =>
  cart.items
    .filter((item) => item.product)
    .map((item) => {
      const p = item.product;
      const v = item.variant;
      const price = pricing.bestOffer(
        v?.price ?? p.price,
        offers.discountsFor(p),
        offers.now,
      ).price;
      const mrp = v?.mrp ?? p.mrp;
      const stock = v?.stock ?? p.stock;
      const categoryOff =
        p.category &&
        typeof p.category === "object" &&
        p.category.status &&
        p.category.status !== "active";
      const status =
        (v && v.status !== "active") || p.mergedInto || categoryOff ? "unlisted" : p.status;
      return {
        productId: p._id,
        variantId: v?._id || null,
        variantLabel: v ? variantService.labelOf(v) : "",
        name: p.name,
        slug: p.slug,
        image: v?.images?.[0]?.url || p.images?.[0]?.url || null,
        mrp,
        price,
        quantity: item.quantity,
        status,
        stock,
        codEligible: p.codEligible !== false,
        lineTotal: price * item.quantity,
        available: status === "active" && stock > 0,
      };
    });

const summary = (cart, offers) => {
  const items = cartView(cart, offers);
  return {
    items,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: items
      .filter((item) => item.available)
      .reduce((sum, item) => sum + item.lineTotal, 0),
    couponCodes: cart.couponCodes || [],
    addressId: cart.addressId || null,
  };
};

const getCart = async (userId, sessionId) => {
  const [cart, offers] = await Promise.all([
    findCart(userId, sessionId),
    offerService.context(),
  ]);
  if (!cart) return { items: [], count: 0, subtotal: 0, couponCodes: [], addressId: null };
  return summary(cart, offers);
};

const checkProduct = async (productId) => {
  const product = await Product.findById(productId).populate({ path: "category", select: "status" });
  if (
    !product ||
    product.status !== "active" ||
    product.mergedInto ||
    !product.category ||
    product.category.status !== "active"
  )
    fail(messages.cart.productNotAvailable, NOT_FOUND, "PRODUCT_UNAVAILABLE");
  return product;
};

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Optimistic concurrency turns a concurrent write into a stale-version error
// instead of a silent lost update; re-reading and replaying the change lets
// both requests land in order.
const withCartRetry = async (load, change) => {
  for (let attempt = 0; ; attempt += 1) {
    const cart = await load();
    const outcome = await change(cart);
    try {
      await cart.save();
      return outcome;
    } catch (err) {
      if (err?.name !== "VersionError" || attempt >= MAX_WRITE_RETRIES - 1) throw err;
      await pause(Math.random() * (attempt + 1));
    }
  }
};

const addToCart = async (userId, productId, quantity = 1, sessionId, variantId) => {
  const wanted = parseQuantity(quantity);
  const product = await checkProduct(productId);
  const variant = await variantService.resolve(product._id, variantId);

  await withCartRetry(
    () => ensureCart(userId, sessionId),
    async (cart) => {
      const items = cart.items.filter(
        (item) => String(item.product?._id || item.product) === String(product._id),
      );
      const legacy = items.find((item) => !item.variant);
      let existing;
      if (!variant) {
        existing = items[0];
      } else {
        existing = items.find((item) => itemVariantId(item) === String(variant._id));
        if (existing) {
          if (legacy) {
            existing.quantity = Math.min((existing.quantity || 0) + (legacy.quantity || 0), MAX_QTY);
            cart.items.pull(legacy._id);
          }
        } else if (legacy && variant.isDefault) {
          existing = legacy;
        } else if (legacy) {
          // A legacy line stands for the default option; give it its real
          // option so the new option can sit beside it as its own line.
          const fallback = await variantService.resolve(product._id);
          if (fallback) legacy.variant = fallback._id;
        }
      }
      const current = existing?.quantity || 0;
      const stock = variant ? variant.stock : product.stock;
      const next = Math.min(current + wanted, Math.min(stock, MAX_QTY));
      if (next <= 0) fail(messages.cart.outOfStock, BAD_REQUEST);
      if (existing) {
        existing.quantity = next;
        if (variant && !existing.variant) existing.variant = variant._id;
      } else {
        cart.items.push({ product: product._id, variant: variant?._id || null, quantity: next });
      }
      stampExpiry(cart, userId);
    },
  );

  if (userId) {
    await User.findByIdAndUpdate(userId, {
      $pull: { wishlist: product._id },
    });
  }
  return getCart(userId, sessionId);
};

const setQuantity = async (userId, productId, quantity, sessionId, variantId) => {
  await withCartRetry(
    () => findCart(userId, sessionId),
    async (cart) => {
      if (!cart) fail(messages.cart.empty, NOT_FOUND);
      let item;
      let legacyDefault = null;
      if (variantId) {
        const found = await findVariantLine(cart, productId, variantId);
        if (!found) fail(messages.cart.notInCart, NOT_FOUND);
        item = found.item;
        legacyDefault = found.variant;
      } else {
        item = findLine(cart, productId, variantId);
        if (!item) fail(messages.cart.notInCart, NOT_FOUND);
      }
      const n = parseQuantity(quantity);
      const product = await checkProduct(productId);
      const variant = item.variant
        ? await variantService.resolve(product._id, item.variant._id)
        : legacyDefault;
      if (item.variant && !variant) fail(messages.cart.optionGone, NOT_FOUND);
      const stock = variant ? variant.stock : product.stock;
      const cap = Math.min(stock, MAX_QTY);
      if (cap <= 0) fail(messages.cart.outOfStock, BAD_REQUEST);
      if (n > cap)
        fail(
          stock <= MAX_QTY ? messages.cart.onlyLeft(cap) : messages.cart.maxAllowed(MAX_QTY),
          BAD_REQUEST,
        );
      item.quantity = n;
      if (!item.variant && variant) item.variant = variant._id;
      stampExpiry(cart, userId);
    },
  );
  return getCart(userId, sessionId);
};

const removeFromCart = async (userId, productId, sessionId, variantId) => {
  await withCartRetry(
    () => findCart(userId, sessionId),
    async (cart) => {
      if (!cart) fail(messages.cart.empty, NOT_FOUND);
      let item;
      if (variantId) {
        const found = await findVariantLine(cart, productId, variantId);
        item = found?.item;
      } else {
        item = findLine(cart, productId, variantId);
      }
      if (!item) fail(messages.cart.notInCart, NOT_FOUND);
      cart.items.pull(item._id);
      stampExpiry(cart, userId);
    },
  );
  return getCart(userId, sessionId);
};

const clearCart = async (userId) => {
  await Cart.findOneAndUpdate({ user: userId }, { $set: { items: [] } });
};

// A guest line that cannot be bought still belongs in the shopper's cart as an
// unavailable line, so it is not lost when the guest cart is deleted.
const restoreSkippedLine = async (userId, productId, quantity, variantId) => {
  const restoredQuantity = parseQuantity(quantity);
  const product = await Product.findById(productId);
  if (!product) return;
  let variant = null;
  if (variantId) {
    if (!/^[0-9a-fA-F]{24}$/.test(String(variantId))) return;
    variant = await Variant.findOne({ _id: String(variantId), product: product._id });
    if (!variant) return;
  } else {
    variant = await variantService.resolve(product._id);
  }

  await withCartRetry(
    () => ensureCart(userId),
    (cart) => {
      if (cart.items.some((item) => sameLine(item, product._id, variant?._id || null))) return;
      cart.items.push({
        product: product._id,
        variant: variant?._id || null,
        quantity: restoredQuantity,
      });
    },
  );
};

const findGuestLine = (guestCart, productId, variantId) =>
  guestCart?.items.find(
    (item) =>
      String(item.product) === String(productId) &&
      String(item.variant || "") === String(variantId || ""),
  );

// Claiming one line with a conditional atomic pull means two concurrent merges
// cannot both process it; only the caller whose filter still matches adds it.
const claimGuestLine = async (guestCartId, lineId) => {
  if (!guestCartId || !lineId) return false;
  const claimed = await Cart.findOneAndUpdate(
    { _id: guestCartId, "items._id": lineId },
    { $pull: { items: { _id: lineId } }, $inc: { __v: 1 } },
    { returnDocument: "before" },
  );
  return Boolean(claimed);
};

const mergeLegacy = async (userId, items) => {
  const skipped = [];
  for (const item of items) {
    const id = item?.product || item?.productId || item?._id;
    if (!/^[0-9a-fA-F]{24}$/.test(String(id))) {
      skipped.push({ productId: String(id ?? ""), reason: messages.common.invalidId });
      continue;
    }
    let quantity;
    try {
      quantity = parseQuantity(item?.quantity === undefined ? 1 : item.quantity);
    } catch (err) {
      skipped.push({ productId: String(id), reason: err.message || messages.common.notAvailable });
      continue;
    }
    try {
      await addToCart(userId, id, quantity, undefined, item?.variantId);
    } catch (err) {
      skipped.push({ productId: String(id), reason: err.message || messages.common.notAvailable });
      await restoreSkippedLine(userId, id, quantity, item?.variantId);
    }
  }
  return skipped;
};

const mergeGuestCart = async (userId, items = [], sessionId) => {
  if (!Array.isArray(items)) return getCart(userId);

  if (!sessionId) {
    const skipped = await mergeLegacy(userId, items);
    return { ...(await getCart(userId)), skipped, guestRemaining: null };
  }

  // With a guest session the DB cart is authoritative for quantities: a
  // client can pick which DB lines to merge, but cannot invent quantities or
  // lines. Each line is pulled atomically before it is added so two concurrent
  // merges cannot process it twice.
  const guestCart = await Cart.findOne({ sessionId: String(sessionId) });
  const skipped = [];
  for (const item of items) {
    const id = item?.product || item?.productId || item?._id;
    if (!/^[0-9a-fA-F]{24}$/.test(String(id))) {
      skipped.push({ productId: String(id ?? ""), reason: messages.common.invalidId });
      continue;
    }
    const guestLine = findGuestLine(guestCart, id, item?.variantId);
    if (!guestLine) continue;

    let quantity;
    try {
      quantity = parseQuantity(guestLine.quantity);
    } catch (err) {
      const claimed = await claimGuestLine(guestCart._id, guestLine._id);
      if (claimed)
        skipped.push({
          productId: String(guestLine.product),
          reason: err.message || messages.common.notAvailable,
        });
      continue;
    }
    if (!(await claimGuestLine(guestCart._id, guestLine._id))) continue;

    const productId = String(guestLine.product);
    const variantId = guestLine.variant ? String(guestLine.variant) : undefined;
    try {
      await addToCart(userId, productId, quantity, undefined, variantId);
    } catch (err) {
      skipped.push({ productId, reason: err.message || messages.common.notAvailable });
      await restoreSkippedLine(userId, productId, quantity, variantId);
    }
  }
  let guestRemaining = 0;
  if (guestCart) {
    await Cart.deleteOne({ _id: guestCart._id, items: { $size: 0 } });
    const remaining = await Cart.findById(guestCart._id).select("items").lean();
    guestRemaining = remaining?.items?.length || 0;
  }
  return { ...(await getCart(userId)), skipped, guestRemaining };
};

const getWishlist = async (userId) => {
  const [user, offers] = await Promise.all([
    User.findById(userId).populate({
      path: "wishlist",
      select: "name slug images price mrp stock status mergedInto discount category",
      populate: { path: "category", select: "status" },
    }),
    offerService.context(),
  ]);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);
  // Match catalog visibility: active, not merged, and in an active category.
  const active = user.wishlist.filter(
    (p) =>
      p &&
      p.status === "active" &&
      !p.mergedInto &&
      p.category &&
      p.category.status === "active",
  );
  const counts = active.length
    ? await Variant.aggregate([
        { $match: { product: { $in: active.map((p) => p._id) }, status: "active" } },
        { $group: { _id: "$product", count: { $sum: 1 } } },
      ])
    : [];
  const countByProduct = new Map(counts.map((row) => [String(row._id), row.count]));
  const items = active.map((p) => ({
    productId: p._id,
    name: p.name,
    slug: p.slug,
    image: p.images?.[0]?.url || null,
    price: pricing.bestOffer(p.price, offers.discountsFor(p), offers.now).price,
    mrp: p.mrp,
    stock: p.stock,
    variantCount: countByProduct.get(String(p._id)) || 0,
  }));
  return { items, count: items.length };
};

const toggleWishlist = async (userId, productId) => {
  const product = await checkProduct(productId);
  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);
  const found = user.wishlist.some((id) => String(id) === String(product._id));
  if (found) user.wishlist.pull(product._id);
  else user.wishlist.push(product._id);
  await user.save();
  return { productId: product._id, saved: !found };
};

const removeFromWishlist = async (userId, productId) => {
  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);
  user.wishlist.pull(productId);
  await user.save();
  return { productId: String(productId), saved: false };
};

module.exports = {
  MAX_QTY,
  parseQuantity,
  getCart,
  addToCart,
  setQuantity,
  removeFromCart,
  clearCart,
  mergeGuestCart,
  getWishlist,
  toggleWishlist,
  removeFromWishlist,
};
