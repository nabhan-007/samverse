const Cart = require("../models/cartModel");
const User = require("../models/userModel");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const pricing = require("../utils/pricing");
const variantService = require("./variantService");
const { BAD_REQUEST, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const MAX_QTY = 10;
const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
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

const ensureCart = async (userId, sessionId) => {
  const key = keyFor(userId, sessionId);
  const cart = await Cart.findOne(key);
  if (cart) return cart;
  return Cart.create({
    ...key,
    items: [],
    expiresAt: userId ? null : new Date(Date.now() + GUEST_TTL_MS),
  });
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
  if (matches.length > 1) fail(messages.cart.chooseOption, BAD_REQUEST);
  return matches[0];
};

const cartView = (cart) =>
  cart.items
    .filter((item) => item.product)
    .map((item) => {
      const p = item.product;
      const v = item.variant;
      const price = pricing.effectivePrice(v?.price ?? p.price, p.discount);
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
        lineTotal: price * item.quantity,
        available: status === "active" && stock > 0 && p.codEligible !== false,
      };
    });

const summary = (cart) => {
  const items = cartView(cart);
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
  const cart = await findCart(userId, sessionId);
  if (!cart) return { items: [], count: 0, subtotal: 0, couponCodes: [], addressId: null };
  return summary(cart);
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
    fail(messages.cart.productNotAvailable, NOT_FOUND);
  return product;
};

const addToCart = async (userId, productId, quantity = 1, sessionId, variantId) => {
  const wanted = parseQuantity(quantity);
  const product = await checkProduct(productId);
  const variant = await variantService.resolve(product._id, variantId);
  const cart = await ensureCart(userId, sessionId);

  const existing = cart.items.find((item) => {
    if (String(item.product?._id || item.product) !== String(product._id)) return false;
    if (!variant) return true;
    if (!item.variant) return Boolean(variant.isDefault);
    return itemVariantId(item) === String(variant._id);
  });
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
  await cart.save();

  if (userId) {
    await User.findByIdAndUpdate(userId, {
      $pull: { wishlist: product._id },
    });
  }
  return getCart(userId, sessionId);
};

const setQuantity = async (userId, productId, quantity, sessionId, variantId) => {
  const cart = await findCart(userId, sessionId);
  if (!cart) fail(messages.cart.empty, NOT_FOUND);
  const item = findLine(cart, productId, variantId);
  if (!item) fail(messages.cart.notInCart, NOT_FOUND);

  const n = parseQuantity(quantity);
  const product = await checkProduct(productId);
  const variant = item.variant
    ? await variantService.resolve(product._id, item.variant._id)
    : item.variant;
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
  stampExpiry(cart, userId);
  await cart.save();
  return getCart(userId, sessionId);
};

const removeFromCart = async (userId, productId, sessionId, variantId) => {
  const cart = await findCart(userId, sessionId);
  if (!cart) fail(messages.cart.empty, NOT_FOUND);
  const item = findLine(cart, productId, variantId);
  if (!item) fail(messages.cart.notInCart, NOT_FOUND);
  cart.items.pull(item._id);
  stampExpiry(cart, userId);
  await cart.save();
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
  const cart = await ensureCart(userId);
  if (cart.items.some((item) => sameLine(item, product._id, variant?._id || null))) return;
  cart.items.push({
    product: product._id,
    variant: variant?._id || null,
    quantity: restoredQuantity,
  });
  await cart.save();
};

const findGuestLine = (guestCart, productId, variantId) =>
  guestCart?.items.find(
    (item) =>
      String(item.product) === String(productId) &&
      String(item.variant || "") === String(variantId || ""),
  );

// A processed line leaves the guest cart as soon as it is merged or restored,
// so a retry can never add the same quantities twice.
const pullGuestLine = async (guestCart, productId, variantId) => {
  if (!guestCart) return;
  const line = findGuestLine(guestCart, productId, variantId);
  if (!line) return;
  guestCart.items.pull(line._id);
  await guestCart.save();
};

const mergeGuestCart = async (userId, items = [], sessionId) => {
  if (!Array.isArray(items)) return getCart(userId);
  const guestCart = sessionId ? await Cart.findOne({ sessionId: String(sessionId) }) : null;
  const skipped = [];
  for (const item of items) {
    const id = item?.product || item?.productId || item?._id;
    if (!/^[0-9a-fA-F]{24}$/.test(String(id))) {
      skipped.push({
        productId: String(id ?? ""),
        reason: messages.common.invalidId,
      });
      await pullGuestLine(guestCart, id, item?.variantId);
      continue;
    }
    let quantity;
    try {
      quantity = parseQuantity(item?.quantity === undefined ? 1 : item.quantity);
    } catch (err) {
      skipped.push({
        productId: String(id),
        reason: err.message || messages.common.notAvailable,
      });
      await pullGuestLine(guestCart, id, item?.variantId);
      continue;
    }
    if (sessionId && (!guestCart || !findGuestLine(guestCart, id, item?.variantId))) {
      continue;
    }
    try {
      await addToCart(userId, id, quantity, undefined, item?.variantId);
    } catch (err) {
      // Carry the reason back so the shopper learns which item did not come
      // across instead of watching it vanish.
      skipped.push({ productId: String(id), reason: err.message || messages.common.notAvailable });
      await restoreSkippedLine(userId, id, quantity, item?.variantId);
    }
    await pullGuestLine(guestCart, id, item?.variantId);
  }
  if (guestCart && guestCart.items.length === 0) await Cart.deleteOne({ _id: guestCart._id });
  return { ...(await getCart(userId)), skipped };
};

const getWishlist = async (userId) => {
  const user = await User.findById(userId).populate({
    path: "wishlist",
    select: "name slug images price mrp stock status",
  });
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);
  const active = user.wishlist.filter((p) => p && p.status === "active");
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
    price: p.price,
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
