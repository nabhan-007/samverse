const Cart = require("../models/cartModel");
const User = require("../models/userModel");
const Product = require("../models/productModel");

const MAX_QTY = 10;

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const keyFor = (userId, sessionId) => {
  if (userId) return { user: userId };
  if (!sessionId) fail("Cart session is missing", 400);
  return { sessionId: String(sessionId) };
};

const findCart = (userId, sessionId) =>
  Cart.findOne(keyFor(userId, sessionId)).populate({
    path: "items.product",
    select: "name slug images price mrp stock status",
  });

const ensureCart = async (userId, sessionId) => {
  const key = keyFor(userId, sessionId);
  const cart = await Cart.findOne(key);
  if (cart) return cart;
  return Cart.create({ ...key, items: [] });
};

const cartView = (cart) =>
  cart.items
    .filter((item) => item.product)
    .map((item) => {
      const p = item.product;
      return {
        productId: p._id,
        name: p.name,
        slug: p.slug,
        image: p.images?.[0]?.url || null,
        mrp: p.mrp,
        price: p.price,
        quantity: item.quantity,
        status: p.status,
        stock: p.stock,
        lineTotal: p.price * item.quantity,
        available: p.status === "active" && p.stock > 0,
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
  const product = await Product.findById(productId);
  if (!product || product.status !== "active") fail("This product is not available", 404);
  return product;
};

const addToCart = async (userId, productId, quantity = 1, sessionId) => {
  const product = await checkProduct(productId);
  const cart = await ensureCart(userId, sessionId);

  const wanted = Math.max(Number(quantity) || 1, 1);
  const existing = cart.items.find(
    (item) => String(item.product) === String(product._id),
  );
  const current = existing?.quantity || 0;
  const next = Math.min(current + wanted, Math.min(product.stock, MAX_QTY));
  if (next <= 0) fail("This product is out of stock", 400);
  if (existing) existing.quantity = next;
  else cart.items.push({ product: product._id, quantity: next });
  await cart.save();

  if (userId) {
    await User.findByIdAndUpdate(userId, {
      $pull: { wishlist: product._id },
    });
  }
  return getCart(userId, sessionId);
};

const setQuantity = async (userId, productId, quantity, sessionId) => {
  const cart = await findCart(userId, sessionId);
  if (!cart) fail("Cart is empty", 404);
  const item = cart.items.find(
    (entry) => String(entry.product?._id || entry.product) === String(productId),
  );
  if (!item) fail("Product is not in your cart", 404);

  const n = Number(quantity);
  if (!Number.isInteger(n) || n < 0) fail("Invalid quantity", 400);
  if (n === 0) {
    cart.items.pull(item._id);
  } else {
    const product = await Product.findById(productId);
    if (!product || product.status !== "active") fail("This product is not available", 404);
    const cap = Math.min(product.stock, MAX_QTY);
    if (cap <= 0) fail("This product is out of stock", 400);
    if (n > cap) fail(product.stock <= MAX_QTY ? `Only ${cap} left in stock` : `Only ${MAX_QTY} allowed per order`, 400);
    item.quantity = n;
  }
  await cart.save();
  return getCart(userId, sessionId);
};

const removeFromCart = async (userId, productId, sessionId) => {
  const cart = await findCart(userId, sessionId);
  if (!cart) fail("Cart is empty", 404);
  const item = cart.items.find(
    (entry) => String(entry.product?._id || entry.product) === String(productId),
  );
  if (!item) fail("Product is not in your cart", 404);
  cart.items.pull(item._id);
  await cart.save();
  return getCart(userId, sessionId);
};

const clearCart = async (userId) => {
  await Cart.findOneAndUpdate({ user: userId }, { $set: { items: [] } });
};

const mergeGuestCart = async (userId, items = [], sessionId) => {
  if (!Array.isArray(items)) return getCart(userId);
  for (const item of items.slice(0, 20)) {
    const id = item?.product || item?.productId || item?._id;
    if (!/^[0-9a-fA-F]{24}$/.test(String(id))) continue;
    try {
      await addToCart(userId, id, Number(item.quantity) || 1);
    } catch {
      // an unavailable product simply does not come across
    }
  }
  if (sessionId) await Cart.deleteOne({ sessionId: String(sessionId) });
  return getCart(userId);
};

const getWishlist = async (userId) => {
  const user = await User.findById(userId).populate({
    path: "wishlist",
    select: "name slug images price mrp stock status",
  });
  if (!user) fail("User not found", 404);
  const items = user.wishlist
    .filter((p) => p && p.status === "active")
    .map((p) => ({
      productId: p._id,
      name: p.name,
      slug: p.slug,
      image: p.images?.[0]?.url || null,
      price: p.price,
      mrp: p.mrp,
      stock: p.stock,
    }));
  return { items, count: items.length };
};

const toggleWishlist = async (userId, productId) => {
  const product = await checkProduct(productId);
  const user = await User.findById(userId);
  if (!user) fail("User not found", 404);
  const found = user.wishlist.some((id) => String(id) === String(product._id));
  if (found) user.wishlist.pull(product._id);
  else user.wishlist.push(product._id);
  await user.save();
  return { productId: product._id, saved: !found };
};

const removeFromWishlist = async (userId, productId) => {
  const user = await User.findById(userId);
  if (!user) fail("User not found", 404);
  user.wishlist.pull(productId);
  await user.save();
  return { productId: String(productId), saved: false };
};

module.exports = {
  MAX_QTY,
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
