const assert = require("node:assert/strict");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const Cart = require("../src/models/cartModel");
const Category = require("../src/models/categoryModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const cartService = require("../src/services/cartService");

const suffix = Date.now().toString(36);
const sessionId = `expiry-${suffix}`;
let category;
let product;
let user;

const daysAway = (date) => (date.getTime() - Date.now()) / 86400000;

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required to run the cart expiry tests");
  await mongoose.connect(process.env.MONGO_URI);
  await Cart.init();
  category = await Category.create({ name: "Expiry Test", slug: `expiry-${suffix}` });
  product = await Product.create({
    name: "Expiry Test Product",
    slug: `expiry-${suffix}`,
    category: category._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.test/expiry-${index}.jpg`,
      publicId: `expiry-test-${index}`,
    })),
    mrp: 1000,
    price: 900,
    stock: 5,
  });
  user = await User.create({
    name: "Expiry Test User",
    email: `expiry-${suffix}@samverse.test`,
    passwordHash: "expiry-test-hash",
    role: "user",
  });
});

after(async () => {
  if (mongoose.connection.readyState === 0) return;
  await Promise.allSettled([
    Cart.deleteMany({ $or: [{ sessionId }, { user: user?._id }] }),
    Product.deleteOne({ _id: product?._id }),
    Category.deleteOne({ _id: category?._id }),
    User.deleteOne({ _id: user?._id }),
  ]);
  await mongoose.disconnect();
});

test("a guest cart gets a 7 day expiry on create", async () => {
  await cartService.addToCart(null, product._id, 1, sessionId);
  const cart = await Cart.findOne({ sessionId });
  assert.ok(cart.expiresAt instanceof Date, "expiresAt should be a date");
  assert.ok(daysAway(cart.expiresAt) > 6.9, "expiry should be about 7 days out");
  assert.ok(daysAway(cart.expiresAt) <= 7, "expiry should not exceed 7 days");
});

test("a guest write refreshes the expiry", async () => {
  await Cart.updateOne({ sessionId }, { $set: { expiresAt: new Date(0) } });
  await cartService.setQuantity(null, product._id, 2, sessionId);
  const cart = await Cart.findOne({ sessionId });
  assert.ok(daysAway(cart.expiresAt) > 6.9, "setQuantity should push the expiry out");
});

test("removing the last item still refreshes the guest expiry", async () => {
  await Cart.updateOne({ sessionId }, { $set: { expiresAt: new Date(0) } });
  await cartService.removeFromCart(null, product._id, sessionId);
  const cart = await Cart.findOne({ sessionId });
  assert.ok(daysAway(cart.expiresAt) > 6.9, "remove should push the expiry out");
});

test("a signed-in cart never expires", async () => {
  await cartService.addToCart(user._id, product._id, 1);
  const cart = await Cart.findOne({ user: user._id });
  assert.equal(cart.expiresAt, null);
});

test("the collection carries the TTL index", async () => {
  const indexes = await Cart.collection.indexes();
  const ttl = indexes.find((index) => index.key.expiresAt === 1);
  assert.ok(ttl, "expiresAt index should exist");
  assert.equal(ttl.expireAfterSeconds, 0);
});
