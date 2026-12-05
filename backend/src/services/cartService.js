const User = require("../models/userModel");
const Product = require("../models/productModel");

const MAX_QTY = 10;

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const cartView = (user) =>
  user.cart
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

const withProducts = (userId) =>
  User.findById(userId).populate({
    path: "cart.product",
    select: "name slug images price mrp stock status",
  });

const getCart = async (userId) => {
  const user = await withProducts(userId);
  if (!user) fail("User not found", 404);
  const items = cartView(user);
  return {
    items,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: items
      .filter((item) => item.available)
      .reduce((sum, item) => sum + item.lineTotal, 0),
  };
};

const checkProduct = async (productId) => {
  const product = await Product.findById(productId);
  if (!product || product.status !== "active")
    fail("This product is not available", 404);
  return product;
};

const addToCart = async (userId, productId, quantity = 1) => {
  const product = await checkProduct(productId);
  const user = await User.findById(userId);
  if (!user) fail("User not found", 404);

  const wanted = Math.max(Number(quantity) || 1, 1);
  const existing = user.cart.find(
    (item) => String(item.product) === String(product._id),
  );
  const current = existing?.quantity || 0;
  const next = Math.min(current + wanted, Math.min(product.stock, MAX_QTY));
  if (next <= 0) fail("This product is out of stock", 400);
  if (existing) existing.quantity = next;
  else user.cart.push({ product: product._id, quantity: next });

  // adding to the cart clears the same product from the wishlist
  user.wishlist = user.wishlist.filter(
    (id) => String(id) !== String(product._id),
  );
  await user.save();
  return getCart(userId);
};

const setQuantity = async (userId, productId, quantity) => {
  const user = await User.findById(userId);
  if (!user) fail("User not found", 404);
  const item = user.cart.find(
    (entry) => String(entry.product) === String(productId),
  );
  if (!item) fail("Product is not in your cart", 404);

  const n = Number(quantity);
  if (!Number.isInteger(n) || n < 0) fail("Invalid quantity", 400);
  if (n === 0) {
    user.cart.pull(item._id);
  } else {
    const product = await Product.findById(productId);
    if (!product || product.status !== "active")
      fail("This product is not available", 404);
    item.quantity = Math.min(n, Math.min(product.stock, MAX_QTY));
  }
  await user.save();
  return getCart(userId);
};

const removeFromCart = async (userId, productId) => {
  const user = await User.findById(userId);
  if (!user) fail("User not found", 404);
  const item = user.cart.find(
    (entry) => String(entry.product) === String(productId),
  );
  if (!item) fail("Product is not in your cart", 404);
  user.cart.pull(item._id);
  await user.save();
  return getCart(userId);
};

const mergeGuestCart = async (userId, items = []) => {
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
  const found = user.wishlist.some(
    (id) => String(id) === String(product._id),
  );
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
  mergeGuestCart,
  getWishlist,
  toggleWishlist,
  removeFromWishlist,
};
