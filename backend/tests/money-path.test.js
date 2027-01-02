const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");
const sharp = require("sharp");

const app = require("../src/app");
const Address = require("../src/models/addressModel");
const Cart = require("../src/models/cartModel");
const Category = require("../src/models/categoryModel");
const Coupon = require("../src/models/couponModel");
const CouponUse = require("../src/models/couponUseModel");
const Product = require("../src/models/productModel");
const Variant = require("../src/models/variantModel");
const User = require("../src/models/userModel");
const Order = require("../src/models/orderModel");
const Review = require("../src/models/reviewModel");
const productService = require("../src/services/productService");
const variantService = require("../src/services/variantService");
const categoryService = require("../src/services/categoryService");
const reviewService = require("../src/services/reviewService");
const couponService = require("../src/services/couponService");
const { validateCoupon } = require("../src/validators/couponValidator");
const messages = require("../src/constants/messages");
const imageStore = require("../src/utils/imageStore");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`.toLowerCase();
const fixtureIds = {
  users: [],
  products: [],
  coupons: [],
  addresses: [],
  categories: [],
};
const guestSessions = [];

let server;
let baseUrl;
let defaultCategory;
let sequence = 0;

const nextSequence = () => {
  sequence += 1;
  return sequence;
};

const request = async (pathname, { method = "GET", token, session, body } = {}) => {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(session ? { "x-cart-session": session } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
};

const makeProduct = async ({ price = 1000, stock = 5 } = {}) => {
  const n = nextSequence();
  const product = await Product.create({
    name: `Money Path Product ${n}`,
    slug: `money-path-${suffix}-${n}`,
    description: "Disposable product created by the money-path test suite.",
    brand: "Samverse Test",
    category: defaultCategory._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/money-path/${suffix}-${n}-${index}.jpg`,
      publicId: `money-path-${suffix}-${n}-${index}`,
    })),
    mrp: price,
    price,
    stock,
    status: "active",
  });
  fixtureIds.products.push(product._id);
  return product;
};

const makeCategory = async () => {
  const n = nextSequence();
  const category = await Category.create({
    name: `Money Path Category ${n}`,
    slug: `money-path-cat-${suffix}-${n}`,
    status: "active",
  });
  fixtureIds.categories.push(category._id);
  return category;
};

const makeCoupon = async (overrides = {}) => {
  const n = nextSequence();
  const coupon = await Coupon.create({
    code: `MP${n}${suffix.slice(-10)}`.toUpperCase().slice(0, 20),
    description: "Disposable money-path test coupon",
    type: "flat",
    value: 100,
    minCartValue: 0,
    expiresAt: null,
    maxUses: null,
    maxUsesPerUser: null,
    scope: "all",
    stackGroup: "catalog",
    isActive: true,
    ...overrides,
  });
  fixtureIds.coupons.push(coupon._id);
  return coupon;
};

const makeScenario = async (productOptions = {}) => {
  const n = nextSequence();
  const user = await User.create({
    name: "Money Path Test User",
    email: `money-path-${suffix}-${n}@samverse.test`,
    passwordHash: "money-path-test-hash",
    role: "user",
    wishlist: [],
  });
  fixtureIds.users.push(user._id);

  const product = await makeProduct(productOptions);
  const secondProduct = await makeProduct(productOptions);
  const address = await Address.create({
    userId: user._id,
    name: "Money Path Test",
    label: "Home",
    address: "1 Test Street",
    city: "calicut",
    state: "kerala",
    pin: "673001",
    phone: "9876543210",
    isDefault: true,
  });
  fixtureIds.addresses.push(address._id);

  return {
    user,
    token: signToken(user),
    product,
    secondProduct,
    address,
  };
};

const addToUserCart = async (token, productId, quantity = 1) => {
  const response = await request(`/user/cart/${productId}`, {
    method: "POST",
    token,
    body: { quantity },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  return response.json.data;
};

const quote = (token, codes, addressId) =>
  request("/user/coupons/quote", {
    method: "POST",
    token,
    body: { codes, addressId },
  });

const checkout = (token, codes, addressId) =>
  request("/user/checkout", {
    method: "POST",
    token,
    body: { codes, addressId },
  });

const defer = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const cleanupFixtures = async () => {
  if (mongoose.connection.readyState === 0) return;
  await Promise.allSettled([
    CouponUse.deleteMany({ coupon: { $in: fixtureIds.coupons } }),
    Cart.deleteMany({
      $or: [
        { user: { $in: fixtureIds.users } },
        { sessionId: { $in: guestSessions } },
      ],
    }),
    Coupon.deleteMany({ _id: { $in: fixtureIds.coupons } }),
    Order.deleteMany({ user: { $in: fixtureIds.users } }),
    Review.deleteMany({ product: { $in: fixtureIds.products } }),
    Address.deleteMany({ userId: { $in: fixtureIds.users } }),
    Variant.deleteMany({ product: { $in: fixtureIds.products } }),
    Product.deleteMany({ _id: { $in: fixtureIds.products } }),
    Category.deleteMany({ _id: { $in: fixtureIds.categories } }),
    User.deleteMany({ _id: { $in: fixtureIds.users } }),
  ]);
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required to run the money-path tests");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required to run the money-path tests");

  await mongoose.connect(process.env.MONGO_URI);
  defaultCategory = await makeCategory();
  await Promise.all([
    User.init(),
    Product.init(),
    Cart.init(),
    Coupon.init(),
    CouponUse.init(),
    Address.init(),
    Order.init(),
    Review.init(),
  ]);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await cleanupFixtures();
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("guest cart is stored on the server, isolated by session, and removable", async () => {
  const { product } = await makeScenario();
  const session = `money-path-guest-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  const otherSession = `${session}-other`;
  guestSessions.push(otherSession);

  let response = await request(`/cart/${product._id}`, {
    method: "POST",
    session,
    body: { quantity: 2 },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.count, 2);
  assert.equal(response.json.data.subtotal, product.price * 2);

  response = await request(`/cart/${product._id}`, {
    method: "PATCH",
    session,
    body: { quantity: 1 },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.items[0].quantity, 1);

  response = await request("/cart", { session: otherSession });
  assert.equal(response.status, 200);
  assert.equal(response.json.data.count, 0);

  response = await request(`/cart/${product._id}`, {
    method: "PATCH",
    session,
    body: { quantity: product.stock + 1 },
  });
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.match(response.json.message, new RegExp(`Only ${product.stock} left in stock`));

  response = await request("/cart", { session });
  assert.equal(response.json.data.items[0].quantity, 1);

  response = await request(`/cart/${product._id}`, {
    method: "DELETE",
    session,
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.count, 0);
});

test("wishlist reports active variant count so multi-option items ask for a choice", async () => {
  const { user, token, product, secondProduct } = await makeScenario();
  const plain = await makeProduct();
  const n = nextSequence();
  await Variant.create([
    {
      product: product._id,
      sku: `wishlist-${suffix}-${n}-a`,
      attributes: { storage: "256GB" },
      mrp: 1000,
      price: 1000,
      stock: 2,
      status: "active",
    },
    {
      product: product._id,
      sku: `wishlist-${suffix}-${n}-b`,
      attributes: { storage: "512GB" },
      mrp: 1200,
      price: 1200,
      stock: 2,
      status: "active",
    },
    {
      product: product._id,
      sku: `wishlist-${suffix}-${n}-c`,
      attributes: { storage: "128GB" },
      mrp: 900,
      price: 900,
      stock: 2,
      status: "unlisted",
    },
    {
      product: secondProduct._id,
      sku: `wishlist-${suffix}-${n}-d`,
      attributes: { storage: "256GB" },
      mrp: 1000,
      price: 1000,
      stock: 2,
      status: "active",
    },
  ]);
  await User.findByIdAndUpdate(user._id, {
    $set: { wishlist: [product._id, secondProduct._id, plain._id] },
  });

  const response = await request("/user/wishlist", { token });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const byId = new Map(response.json.data.items.map((item) => [String(item.productId), item]));
  assert.equal(byId.get(String(product._id)).variantCount, 2);
  assert.equal(byId.get(String(secondProduct._id)).variantCount, 1);
  assert.equal(byId.get(String(plain._id)).variantCount, 0);
  assert.equal(byId.get(String(product._id)).name, product.name);
  assert.equal(byId.get(String(product._id)).price, product.price);
});

test("login merge moves the guest cart into the user cart and deletes the guest cart", async () => {
  const { user, token, product, secondProduct } = await makeScenario();
  await User.findByIdAndUpdate(user._id, { $set: { wishlist: [product._id, secondProduct._id] } });
  const session = `money-path-merge-${suffix}-${nextSequence()}`;
  guestSessions.push(session);

  await request(`/cart/${product._id}`, { method: "POST", session, body: { quantity: 2 } });
  await request(`/cart/${secondProduct._id}`, { method: "POST", session, body: { quantity: 1 } });
  const guestCart = await request("/cart", { session });
  assert.equal(guestCart.json.data.count, 3);

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: {
      items: guestCart.json.data.items.map((item) => ({
        product: item.productId,
        quantity: item.quantity,
      })),
      sessionId: session,
    },
  });

  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.count, 3);
  assert.equal(merged.json.data.guestRemaining, 0);
  assert.equal(merged.json.data.items.find((item) => String(item.productId) === String(product._id)).quantity, 2);
  assert.equal(merged.json.data.items.find((item) => String(item.productId) === String(secondProduct._id)).quantity, 1);

  const guestAfterMerge = await request("/cart", { session });
  assert.equal(guestAfterMerge.json.data.count, 0);
  assert.equal(await Cart.exists({ sessionId: session }), null);

  const refreshedUser = await User.findById(user._id).select("wishlist");
  assert.deepEqual(refreshedUser.wishlist.map(String), []);
});

test("a merge reports guestRemaining > 0 when a guest line missing from the client snapshot remains", async () => {
  const { token, product, secondProduct } = await makeScenario({ price: 1000, stock: 5 });
  const session = `money-path-merge-remaining-${suffix}-${nextSequence()}`;
  guestSessions.push(session);

  await request(`/cart/${product._id}`, { method: "POST", session, body: { quantity: 1 } });
  // Another tab adds a line after this client snapshot was taken.
  await request(`/cart/${secondProduct._id}`, { method: "POST", session, body: { quantity: 1 } });

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: {
      items: [{ product: product._id, quantity: 1 }],
      sessionId: session,
    },
  });

  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.count, 1);
  assert.equal(merged.json.data.guestRemaining, 1);
  assert.ok(await Cart.exists({ sessionId: session }));
});

test("a guest cart item that cannot be added is reported and kept as unavailable", async () => {
  const { token, product } = await makeScenario({ stock: 0 });

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: { items: [{ product: product._id, quantity: 1 }] },
  });

  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.guestRemaining, null);
  assert.equal(merged.json.data.skipped.length, 1);
  assert.equal(String(merged.json.data.skipped[0].productId), String(product._id));
  assert.match(merged.json.data.skipped[0].reason, /out of stock/i);
  assert.equal(merged.json.data.items.length, 1);
  assert.equal(String(merged.json.data.items[0].productId), String(product._id));
  assert.equal(merged.json.data.items[0].available, false);

  const cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.count, 1);

  const removed = await request(`/user/cart/${product._id}`, { method: "DELETE", token });
  assert.equal(removed.status, 200, JSON.stringify(removed.json));
  assert.equal(removed.json.data.count, 0);
});

test("coupon quote applies valid discounts and rejects expired, scoped, multi-code, and exhausted requests", async () => {
  const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 2);

  const valid = await makeCoupon({ value: 250 });
  const expired = await makeCoupon({
    type: "percent",
    value: 10,
    expiresAt: new Date(Date.now() - 1000),
  });
  const sameStack = await makeCoupon({ type: "percent", value: 10 });
  const wrongProduct = await makeCoupon({
    value: 50,
    scope: "product",
    productIds: [secondProduct._id],
    stackGroup: "payment",
  });
  const exhaustedGlobally = await makeCoupon({ value: 50, maxUses: 1, usedCount: 1, stackGroup: "payment" });
  const exhaustedForUser = await makeCoupon({ value: 50, maxUsesPerUser: 1, stackGroup: "payment" });
  await CouponUse.create({
    coupon: exhaustedForUser._id,
    user: user._id,
    orderRef: `SV-EXISTING-${nextSequence()}`,
  });

  let response = await quote(token, [valid.code], address._id);
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.subtotal, 2000);
  assert.equal(response.json.data.totalDiscount, 250);
  assert.equal(response.json.data.total, 1750);

  response = await quote(token, [expired.code], address._id);
  assert.equal(response.json.data.discounts.length, 0);
  assert.match(response.json.data.rejected[0].reason, /expired/i);

  response = await quote(token, [valid.code, sameStack.code], address._id);
  assert.equal(response.status, 400);
  assert.match(response.json.message, /only one coupon/i);

  response = await quote(token, [wrongProduct.code], address._id);
  assert.equal(response.json.data.discounts.length, 0);
  assert.match(response.json.data.rejected[0].reason, /does not apply/i);

  response = await quote(token, [exhaustedGlobally.code], address._id);
  assert.match(response.json.data.rejected[0].reason, /usage limit/i);

  response = await quote(token, [exhaustedForUser.code], address._id);
  assert.match(response.json.data.rejected[0].reason, /already used/i);
});

test("a state-restricted coupon reads the delivery address state, not the profile", async () => {
  const { token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);

  const keralaOnly = await makeCoupon({ value: 100, eligibleStates: ["kerala"] });
  let response = await quote(token, [keralaOnly.code], address._id);
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.discounts.length, 1, "Kerala address should match a Kerala coupon");

  const tamilNaduOnly = await makeCoupon({
    value: 100,
    eligibleStates: ["tamil nadu"],
    stackGroup: "payment",
  });
  response = await quote(token, [tamilNaduOnly.code], address._id);
  assert.equal(response.json.data.discounts.length, 0);
  assert.match(response.json.data.rejected[0].reason, /delivery state/i);
});

test("more than one coupon code is refused before any lookup", async () => {
  const { token } = await makeScenario();

  const response = await quote(token, ["A", "B"], undefined);
  assert.equal(response.status, 400);
  assert.match(response.json.message, /only one coupon/i);
});

test("applicable coupons checks every code against one prepared cart", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const open = await makeCoupon({ value: 100 });
  const spent = await makeCoupon({ value: 50, maxUsesPerUser: 1, stackGroup: "payment" });
  await CouponUse.create({ coupon: spent._id, user: user._id, orderRef: "SV-TEST" });

  const response = await request("/user/coupons/applicable", {
    method: "POST",
    token,
    body: { addressId: address._id },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.ok(response.json.data.applicable.some((coupon) => coupon.code === open.code));
  const blocked = response.json.data.ineligible.find((coupon) => coupon.code === spent.code);
  assert.ok(blocked, "an exhausted per-user coupon must not be applicable");
  assert.match(blocked.reason, /already used/i);
});

test("holding one coupon still offers other coupons as replacements", async () => {
  const { token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const held = await makeCoupon({ value: 100, stackGroup: "catalog" });
  const other = await makeCoupon({ value: 80, stackGroup: "catalog" });
  const payment = await makeCoupon({ value: 50, stackGroup: "payment" });

  const response = await request("/user/coupons/applicable", {
    method: "POST",
    token,
    body: { addressId: address._id, codes: [held.code] },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const listed = response.json.data.applicable;
  assert.ok(
    listed.some((coupon) => coupon.code === held.code && coupon.applied),
    "the held coupon stays listed and is marked applied",
  );
  assert.ok(
    listed.some((coupon) => coupon.code === other.code && !coupon.applied),
    "another coupon stays selectable because picking it replaces the held one",
  );
  assert.ok(
    listed.some((coupon) => coupon.code === payment.code && !coupon.applied),
    "a coupon from another group is also a valid replacement",
  );
});

test("successful checkout decrements stock, records one coupon use, and clears the cart", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 2);
  const coupon = await makeCoupon({ value: 250 });

  const response = await checkout(token, [coupon.code], address._id);
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.match(response.json.data.orderRef, /^SV-/);
  assert.equal(response.json.data.totalDiscount, 250);
  assert.equal(response.json.data.total, 1750);

  const refreshedProduct = await Product.findById(product._id).select("stock");
  const refreshedCoupon = await Coupon.findById(coupon._id).select("usedCount");
  const couponUses = await CouponUse.find({ coupon: coupon._id, user: user._id });
  const refreshedCart = await Cart.findOne({ user: user._id }).select("items couponCodes addressId");

  assert.equal(refreshedProduct.stock, 3);
  assert.equal(refreshedCoupon.usedCount, 1);
  assert.equal(couponUses.length, 1);
  assert.equal(couponUses[0].orderRef, response.json.data.orderRef);
  assert.equal(refreshedCart.items.length, 0);
  assert.deepEqual(refreshedCart.couponCodes, []);
  assert.equal(String(refreshedCart.addressId), String(address._id));

  const order = await Order.findOne({ orderRef: response.json.data.orderRef });
  assert.ok(order, "checkout should persist an order record");
  assert.equal(order.items.length, 1);
  assert.equal(order.items[0].name, product.name);
  assert.equal(order.items[0].quantity, 2);
  assert.equal(order.items[0].lineTotal, 2000);
  assert.equal(order.items[0].brand, "Samverse Test");
  assert.equal(String(order.items[0].category), String(defaultCategory._id));
  assert.equal(order.total, 1750);
  assert.equal(order.address.city, "calicut");
  assert.equal(order.discounts[0].code, coupon.code);

  const receipt = await request(`/user/orders/${response.json.data.orderRef}`, { token });
  assert.equal(receipt.status, 200, JSON.stringify(receipt.json));
  assert.equal(receipt.json.data.total, 1750);
  assert.equal(receipt.json.data.items[0].quantity, 2);

  const other = await makeScenario();
  const foreign = await request(`/user/orders/${response.json.data.orderRef}`, { token: other.token });
  assert.equal(foreign.status, 404);
});

test("a fully cancelled order releases its coupon", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const coupon = await makeCoupon({ value: 100 });
  await addToUserCart(token, product._id, 1);

  const placed = await checkout(token, [coupon.code], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 1);

  const cancelled = await request(`/user/orders/${placed.json.data.orderRef}/cancel`, {
    method: "POST",
    token,
    body: {},
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.status, "cancelled");
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 0);
  assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: user._id }), 0);
});

test("two simultaneous checkouts place one order and take stock once", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);

  const [first, second] = await Promise.all([
    checkout(token, [], address._id),
    checkout(token, [], address._id),
  ]);
  assert.deepEqual([first.status, second.status].sort(), [200, 409]);

  assert.equal(await Order.countDocuments({ user: user._id }), 1);
  const refreshed = await Product.findById(product._id).select("stock");
  assert.equal(refreshed.stock, 4);
  const cart = await Cart.findOne({ user: user._id }).select("items");
  assert.equal(cart.items.length, 0);
});

test("a coupon-use row is unique per coupon, user, and order", async () => {
  const { user } = await makeScenario();
  const coupon = await makeCoupon();
  const row = {
    coupon: coupon._id,
    user: user._id,
    orderRef: `SV-UNIQUE-${suffix}-${nextSequence()}`,
  };
  await CouponUse.create(row);
  await assert.rejects(CouponUse.create(row), (err) => err.code === 11000);
});

test("two simultaneous checkouts cannot both pass a per-user coupon cap", async () => {
  const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const coupon = await makeCoupon({ value: 100, maxUsesPerUser: 1 });

  const defer = () => {
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };
  const originalStartSession = mongoose.startSession;
  const firstHit = defer();
  const firstGo = defer();
  const secondHit = defer();
  const secondGo = defer();
  let calls = 0;
  mongoose.startSession = function (...args) {
    calls += 1;
    const run = () => originalStartSession.apply(mongoose, args);
    if (calls === 1) {
      firstHit.resolve();
      return firstGo.promise.then(run);
    }
    if (calls === 2) {
      secondHit.resolve();
      return secondGo.promise.then(run);
    }
    return run();
  };

  try {
    // First checkout quotes only product; pause before its transaction starts.
    const first = checkout(token, [coupon.code], address._id);
    await firstHit.promise;
    // A second line arrives; the second checkout quotes both lines.
    await addToUserCart(token, secondProduct._id, 1);
    const second = checkout(token, [coupon.code], address._id);
    await secondHit.promise;

    firstGo.resolve();
    const firstResponse = await first;
    assert.equal(firstResponse.status, 200, JSON.stringify(firstResponse.json));

    secondGo.resolve();
    const secondResponse = await second;
    assert.equal(secondResponse.status, 409, JSON.stringify(secondResponse.json));
    assert.equal(secondResponse.json.message, "Your cart has changed. Please refresh and try again.");

    assert.equal(await Order.countDocuments({ user: user._id }), 1);
    assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: user._id }), 1);
    assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 1);
    const cart = await Cart.findOne({ user: user._id }).select("items");
    assert.deepEqual(cart.items.map((item) => String(item.product)), [String(secondProduct._id)]);
    assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
    assert.equal((await Product.findById(secondProduct._id).select("stock")).stock, 5);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("parallel checkouts with an unlimited-use coupon still honour maxUsesPerUser", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const coupon = await makeCoupon({ value: 100, maxUses: null, maxUsesPerUser: 1 });

  const settled = await Promise.allSettled([
    checkout(token, [coupon.code], address._id),
    checkout(token, [coupon.code], address._id),
  ]);
  const statuses = settled
    .map((result) => (result.status === "fulfilled" ? result.value.status : "rejected"))
    .sort();
  assert.deepEqual(statuses, [200, 409]);
  const failed = settled.find((result) => result.status === "fulfilled" && result.value.status === 409);
  assert.ok(failed, JSON.stringify(settled));

  assert.equal(await Order.countDocuments({ user: user._id }), 1);
  assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: user._id }), 1);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 1);
});

test("a simulated coupon-write failure leaves stock, coupon counts, and cart unchanged", async () => {
  const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  await addToUserCart(token, secondProduct._id, 1);
  const coupon = await makeCoupon({ value: 100 });

  const originalInsertMany = CouponUse.insertMany;
  CouponUse.insertMany = async () => {
    throw new Error("Simulated coupon write failure");
  };

  let failedResponse;
  try {
    failedResponse = await checkout(token, [coupon.code], address._id);
  } finally {
    CouponUse.insertMany = originalInsertMany;
  }

  assert.equal(failedResponse.status, 500);
  assert.equal(failedResponse.json.message, "Something went wrong on our side. Please try again.");
  assert.ok(!failedResponse.json.message.includes("Simulated"));

  const [firstAfterFailure, secondAfterFailure, couponAfterFailure, cartAfterFailure] = await Promise.all([
    Product.findById(product._id).select("stock"),
    Product.findById(secondProduct._id).select("stock"),
    Coupon.findById(coupon._id).select("usedCount"),
    Cart.findOne({ user: user._id }).select("items"),
  ]);
  assert.equal(firstAfterFailure.stock, 5);
  assert.equal(secondAfterFailure.stock, 5);
  assert.equal(couponAfterFailure.usedCount, 0);
  assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: user._id }), 0);
  assert.equal(cartAfterFailure.items.length, 2);

  const successfulResponse = await checkout(token, [coupon.code], address._id);
  assert.equal(successfulResponse.status, 200, JSON.stringify(successfulResponse.json));
  assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
  assert.equal((await Product.findById(secondProduct._id).select("stock")).stock, 4);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 1);
});

test("insufficient stock at checkout fails before changing any product stock", async () => {
  const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
  await Product.findByIdAndUpdate(secondProduct._id, { $set: { stock: 0 } });
  await Cart.create({
    user: user._id,
    items: [
      { product: product._id, quantity: 1 },
      { product: secondProduct._id, quantity: 1 },
    ],
  });
  const coupon = await makeCoupon({ value: 100 });

  const response = await checkout(token, [coupon.code], address._id);
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.match(response.json.message, /only 0 left/i);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
  assert.equal((await Product.findById(secondProduct._id).select("stock")).stock, 0);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 0);
  assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: user._id }), 0);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items.length, 2);
});

test("admin product service stores guided spec fields and replaces them on update", async () => {
  const category = await makeCategory();
  const n = nextSequence();
  const body = {
    name: `Specs Test Product ${n}`,
    slug: `specs-test-${suffix}-${n}`,
    description: "Specs write-path test product.",
    brand: "Samverse Test",
    category: category._id,
    mrp: 2000,
    price: 1500,
    stock: 3,
    highlights: "First highlight\nSecond highlight",
    codEligible: "true",
    homePlacement: "none",
    images: JSON.stringify([1, 2, 3].map((i) => ({
      url: `https://example.com/specs/${suffix}-${n}-${i}.jpg`,
      publicId: `specs-${suffix}-${n}-${i}`,
    }))),
    specs: JSON.stringify({
      displaySize: 6.8,
      displayType: "Dynamic AMOLED 2X",
      refreshRate: 120,
      ramGB: [12],
      storageGB: [256, 512],
      cameraMP: [200, 50],
      batteryMah: 5000,
      network5g: true,
      nfc: true,
      specialFeatures: ["IP68", "Wireless charging"],
      bogusKey: "must be dropped",
    }),
  };

  const created = await productService.createProduct(body, []);
  fixtureIds.products.push(created._id);
  try {
    assert.deepEqual(created.specs.ramGB, [12]);
    assert.deepEqual(created.specs.cameraMP, [200, 50]);
    assert.equal(created.specs.displaySize, 6.8);
    assert.equal(created.specs.nfc, true);
    assert.equal(created.specs.bogusKey, undefined);
    assert.deepEqual(created.highlights, ["First highlight", "Second highlight"]);

    const updated = await productService.updateProduct(created._id, {
      ...body,
      specs: JSON.stringify({ chipset: "Test Chip", batteryMah: 4500 }),
    }, []);
    assert.equal(updated.specs.chipset, "Test Chip");
    assert.equal(updated.specs.batteryMah, 4500);
    assert.equal(updated.specs.displayType, undefined);
  } finally {
    await Product.deleteMany({ _id: created._id });
  }
});

test("removing a product image keeps files a variant still references", async (t) => {
  const category = await makeCategory();
  const n = nextSequence();
  // Five images: the update must keep at least three, while two are removed.
  const images = [1, 2, 3, 4, 5].map((index) => ({
    url: `https://example.com/product-images/${suffix}-${n}-${index}.jpg`,
    publicId: `product-images-${suffix}-${n}-${index}`,
  }));

  const product = await Product.create({
    name: `Product Images ${n}`,
    slug: `product-images-${suffix}-${n}`,
    description: "Disposable product created by the image-deletion test.",
    brand: "Samverse Test",
    category: category._id,
    images,
    mrp: 1000,
    price: 900,
    stock: 3,
    status: "active",
  });
  fixtureIds.products.push(product._id);

  await Variant.create({
    product: product._id,
    sku: `product-images-${suffix}-${n}`,
    attributes: { storage: "256GB" },
    images: [images[1]],
    mrp: 1000,
    price: 900,
    stock: 3,
    status: "active",
  });

  const deleted = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    deleted.push(publicId);
  });

  await productService.updateProduct(
    product._id,
    {
      name: product.name,
      slug: product.slug,
      category: category._id,
      images: JSON.stringify([images[0], images[2], images[4]]),
      mrp: 1000,
      price: 900,
      stock: 3,
      codEligible: true,
      homePlacement: "none",
    },
    [],
  );

  assert.deepEqual(deleted, [images[3].publicId]);
  assert.ok(
    !deleted.includes(images[1].publicId),
    "img2 is still shown by the variant and must not be deleted",
  );
});

test("review list reports star distribution and verified buyers from persisted orders", async () => {
  const { token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const other = await makeScenario({ price: 1000, stock: 5 });

  await addToUserCart(token, product._id, 1);
  const bought = await checkout(token, [], address._id);
  assert.equal(bought.status, 200, JSON.stringify(bought.json));

  const buyerReview = await request(`/user/reviews/${product._id}`, {
    method: "POST",
    token,
    body: { rating: 5, title: "Great", body: "Works well and arrived quickly." },
  });
  assert.equal(buyerReview.status, 200, JSON.stringify(buyerReview.json));

  const otherReview = await request(`/user/reviews/${product._id}`, {
    method: "POST",
    token: other.token,
    body: { rating: 1, title: "Meh", body: "Not what I expected at all." },
  });
  assert.equal(otherReview.status, 200, JSON.stringify(otherReview.json));

  const listed = await request(`/products/${product._id}/reviews`);
  assert.equal(listed.status, 200, JSON.stringify(listed.json));
  assert.deepEqual(listed.json.data.distribution, { 1: 1, 2: 0, 3: 0, 4: 0, 5: 1 });

  const byRating = new Map(listed.json.data.reviews.map((r) => [r.rating, r]));
  assert.equal(byRating.get(5).verifiedBuyer, true);
  assert.equal(byRating.get(1).verifiedBuyer, false);
});

test("helpful votes toggle per user and review photos cap at three", async (t) => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const other = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const bought = await checkout(token, [], address._id);
  assert.equal(bought.status, 200, JSON.stringify(bought.json));

  let saved = 0;
  t.mock.method(imageStore, "save", async () => {
    saved += 1;
    return {
      url: `https://example.com/review-photos/${suffix}-${saved}.jpg`,
      publicId: `review-photos-${suffix}-${saved}`,
    };
  });
  const review = await reviewService.create(user._id, {
    productId: String(product._id),
    rating: 4,
    title: "Good",
    body: "Works well overall, happy with it.",
    files: [1, 2, 3, 4].map((i) => ({ buffer: Buffer.from(String(i)), mimetype: "image/jpeg" })),
  });
  assert.equal(saved, 3);
  assert.equal(review.images.length, 3);
  assert.equal(review.helpfulCount, 0);

  const on = await reviewService.toggleHelpful(other.user._id, review._id);
  assert.deepEqual(on, { reviewId: review._id, helpfulCount: 1, helpfulByMe: true });

  const listed = await reviewService.listForProduct(String(product._id), String(other.user._id));
  assert.equal(listed.reviews[0].helpfulCount, 1);
  assert.equal(listed.reviews[0].helpfulByMe, true);
  assert.equal(listed.reviews[0].images.length, 3);

  const off = await reviewService.toggleHelpful(other.user._id, review._id);
  assert.equal(off.helpfulCount, 0);
  assert.equal(off.helpfulByMe, false);

  await assert.rejects(
    reviewService.toggleHelpful(user._id, review._id),
    /own review/,
  );
});

test("product detail separates an unlisted product from a deleted one", async () => {
  const { product } = await makeScenario();

  await Product.updateOne({ _id: product._id }, { status: "unlisted" });
  let response = await request(`/products/${product._id}`);
  assert.equal(response.status, 409);
  assert.equal(response.json.code, "PRODUCT_UNAVAILABLE");
  assert.match(response.json.message, /not available/i);

  await Product.updateOne({ _id: product._id }, { status: "deleted" });
  response = await request(`/products/${product._id}`);
  assert.equal(response.status, 404);
  assert.equal(response.json.message, "Product not found");
});

test("a blocked category leaves the storefront but stays in admin", async () => {
  const category = await makeCategory();
  const product = await makeProduct();
  await Product.updateOne({ _id: product._id }, { category: category._id });

  let response = await request(`/products?category=${category.slug}`);
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.products.length, 1);

  const blocked = await categoryService.setCategoryStatus(String(category._id), "unlisted");
  assert.equal(blocked.status, "unlisted");

  response = await request(`/products?category=${category.slug}`);
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.products.length, 0);

  response = await request(`/products?search=${encodeURIComponent(product.name)}`);
  assert.equal(response.json.products.some((row) => String(row._id) === String(product._id)), false);

  response = await request(`/products/${product._id}`);
  assert.equal(response.status, 409);
  assert.equal(response.json.code, "PRODUCT_UNAVAILABLE");

  const adminList = await categoryService.listCategories({ status: "active", limit: 50 });
  assert.ok(adminList.categories.some((row) => String(row._id) === String(category._id)));

  await categoryService.setCategoryStatus(String(category._id), "active");
  response = await request(`/products/${product._id}`);
  assert.equal(response.status, 200, JSON.stringify(response.json));
});

test("cart edits never touch product stock, only checkout does", async () => {
  const { token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const stockNow = async () => (await Product.findById(product._id).select("stock")).stock;

  await addToUserCart(token, product._id, 2);
  assert.equal(await stockNow(), 5);

  const changed = await request(`/user/cart/${product._id}`, { method: "PATCH", token, body: { quantity: 4 } });
  assert.equal(changed.status, 200, JSON.stringify(changed.json));
  assert.equal(await stockNow(), 5);

  const removed = await request(`/user/cart/${product._id}`, { method: "DELETE", token });
  assert.equal(removed.status, 200, JSON.stringify(removed.json));
  assert.equal(await stockNow(), 5);

  await addToUserCart(token, product._id, 3);
  const placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal(await stockNow(), 2);
});

test("two options of one product keep their own stock and cart line", async () => {
  const { token, product, address } = await makeScenario({ price: 1000, stock: 9 });
  const variants = await variantService.replaceVariants(product._id, [
    { storage: "128GB", mrp: 1000, price: 900, stock: 4 },
    { storage: "256GB", mrp: 1200, price: 1100, stock: 5 },
  ]);
  assert.equal(variants.length, 2);
  const cheap = variants.find((variant) => variant.label === "128GB");
  const rich = variants.find((variant) => variant.label === "256GB");

  let response = await request(`/user/cart/${product._id}`, {
    method: "POST",
    token,
    body: { quantity: 1, variantId: cheap._id },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  response = await request(`/user/cart/${product._id}`, {
    method: "POST",
    token,
    body: { quantity: 2, variantId: rich._id },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.items.length, 2);
  assert.equal(response.json.data.items.find((item) => item.variantLabel === "128GB").price, 900);
  assert.equal(response.json.data.items.find((item) => item.variantLabel === "256GB").lineTotal, 2200);

  const placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal((await Variant.findById(cheap._id)).stock, 3);
  assert.equal((await Variant.findById(rich._id)).stock, 3);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 6);
});

test("replaceVariants accepts colour-owned seed images outside the product gallery", async () => {
  const { product } = await makeScenario({ price: 1000, stock: 4 });
  const colourImages = [
    { url: "/uploads/products/seed/seed-a-1.jpg", publicId: "seed-a-1" },
    { url: "/uploads/products/seed/seed-b-1.jpg", publicId: "seed-b-1" },
  ];
  const variants = await variantService.replaceVariants(
    product._id,
    [
      { storage: "", colour: "Colour A", mrp: 1000, price: 900, stock: 2, images: [{ publicId: "seed-a-1" }] },
      { storage: "", colour: "Colour B", mrp: 1000, price: 900, stock: 2, images: [{ publicId: "seed-b-1" }] },
    ],
    colourImages,
  );
  const byColour = Object.fromEntries(variants.map((variant) => [variant.attributes.colour, variant]));
  const picked = (variant) => (variant.images || []).map((image) => [image.url, image.publicId]);
  assert.deepEqual(picked(byColour["Colour A"]), [[colourImages[0].url, colourImages[0].publicId]]);
  assert.deepEqual(picked(byColour["Colour B"]), [[colourImages[1].url, colourImages[1].publicId]]);
  assert.equal((await Product.findById(product._id)).images.length, 3, "product gallery stays separate");

  await assert.rejects(
    () =>
      variantService.replaceVariants(
        product._id,
        [{ storage: "", colour: "Colour C", mrp: 1000, price: 900, stock: 1, images: [{ publicId: "seed-c-1" }] }],
        colourImages,
      ),
    (err) => err.status === 400,
  );
});

test("legacy cart lines match the default option and upgrade beside new options", async () => {
  const { user, token, product } = await makeScenario({ price: 1000, stock: 9 });
  const variants = await variantService.replaceVariants(product._id, [
    { storage: "128GB", mrp: 1000, price: 900, stock: 4 },
    { storage: "256GB", mrp: 1200, price: 1100, stock: 5 },
  ]);
  const base = variants.find((variant) => variant.label === "128GB");
  const rich = variants.find((variant) => variant.label === "256GB");
  const seedLegacy = () =>
    Cart.updateOne(
      { user: user._id },
      { $set: { items: [{ product: product._id, variant: null, quantity: 2 }] } },
      { upsert: true },
    );

  await seedLegacy();
  let response = await request(`/user/cart/${product._id}`, {
    method: "PATCH",
    token,
    body: { quantity: 3, variantId: String(base._id) },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.items.length, 1);
  assert.equal(String(response.json.data.items[0].variantId), String(base._id));
  assert.equal(response.json.data.items[0].quantity, 3);

  await seedLegacy();
  response = await request(`/user/cart/${product._id}`, {
    method: "POST",
    token,
    body: { quantity: 1, variantId: String(rich._id) },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.items.length, 2);
  const upgraded = response.json.data.items.find((item) => item.variantLabel === "128GB");
  assert.equal(String(upgraded.variantId), String(base._id));
  assert.equal(upgraded.quantity, 2);
  assert.equal(response.json.data.items.find((item) => item.variantLabel === "256GB").quantity, 1);

  response = await request(`/user/cart/${product._id}?variantId=${base._id}`, {
    method: "DELETE",
    token,
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.items.length, 1);
  assert.equal(response.json.data.items[0].variantLabel, "256GB");
});

test("a live discount lowers the price, a coupon cannot pass zero, and an ended sale restores it", async () => {
  const { token, product, address } = await makeScenario({ price: 1000, stock: 3 });
  await Product.updateOne(
    { _id: product._id },
    { $set: { discount: { type: "percent", value: 25, startsAt: null, endsAt: null } } },
  );

  const cart = await addToUserCart(token, product._id);
  assert.equal(cart.items[0].price, 750);
  assert.equal(cart.items[0].mrp, 1000);

  const coupon = await makeCoupon({ type: "flat", value: 5000 });
  const quoted = await quote(token, [coupon.code], address._id);
  assert.equal(quoted.status, 200, JSON.stringify(quoted.json));
  assert.equal(quoted.json.data.total, 0);

  const placed = await checkout(token, [coupon.code], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal(placed.json.data.items[0].price, 750);
  assert.equal(placed.json.data.items[0].mrp, 1000);
  assert.equal(placed.json.data.total, 0);

  await Product.updateOne(
    { _id: product._id },
    { $set: { "discount.endsAt": new Date(Date.now() - 1000) } },
  );
  const after = await request(`/products/${product._id}`);
  assert.equal(after.status, 200, JSON.stringify(after.json));
  assert.equal(after.json.product.price, 1000);
  assert.equal(after.json.product.discountPercent, 0);
});

test("an overlapping checkout cannot sell the same quoted line twice and keeps the late line", async () => {
  const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);

  const originalStartSession = mongoose.startSession;
  const firstHit = defer();
  const firstGo = defer();
  const secondHit = defer();
  const secondGo = defer();
  let calls = 0;
  mongoose.startSession = function (...args) {
    calls += 1;
    const run = () => originalStartSession.apply(mongoose, args);
    if (calls === 1) {
      firstHit.resolve();
      return firstGo.promise.then(run);
    }
    if (calls === 2) {
      secondHit.resolve();
      return secondGo.promise.then(run);
    }
    return run();
  };

  try {
    const first = checkout(token, [], address._id);
    await firstHit.promise;
    await addToUserCart(token, secondProduct._id, 1);
    const second = checkout(token, [], address._id);
    await secondHit.promise;

    firstGo.resolve();
    const firstResponse = await first;
    assert.equal(firstResponse.status, 200, JSON.stringify(firstResponse.json));

    secondGo.resolve();
    const secondResponse = await second;
    assert.equal(secondResponse.status, 409, JSON.stringify(secondResponse.json));
    assert.match(secondResponse.json.message, /changed/i);

    assert.equal(await Order.countDocuments({ user: user._id }), 1);
    assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
    assert.equal((await Product.findById(secondProduct._id).select("stock")).stock, 5);
    const cart = await Cart.findOne({ user: user._id }).select("items");
    assert.equal(cart.items.length, 1);
    assert.equal(String(cart.items[0].product), String(secondProduct._id));
    assert.equal(cart.items[0].quantity, 1);
    const orders = await Order.find({ user: user._id });
    assert.deepEqual(orders[0].items.map((item) => String(item.product)), [String(product._id)]);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("a quoted line whose quantity changed before commit rejects checkout without side effects", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const coupon = await makeCoupon({ value: 100 });

  const originalStartSession = mongoose.startSession;
  const hit = defer();
  const go = defer();
  let calls = 0;
  mongoose.startSession = function (...args) {
    calls += 1;
    const run = () => originalStartSession.apply(mongoose, args);
    if (calls === 1) {
      hit.resolve();
      return go.promise.then(run);
    }
    return run();
  };

  try {
    const pending = checkout(token, [coupon.code], address._id);
    await hit.promise;
    const changed = await request(`/user/cart/${product._id}`, {
      method: "PATCH",
      token,
      body: { quantity: 3 },
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    go.resolve();
    const response = await pending;
    assert.equal(response.status, 409, JSON.stringify(response.json));
    assert.match(response.json.message, /changed/i);

    assert.equal(await Order.countDocuments({ user: user._id }), 0);
    assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
    assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 0);
    assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: user._id }), 0);
    const cart = await Cart.findOne({ user: user._id });
    assert.equal(cart.items.length, 1);
    assert.equal(cart.items[0].quantity, 3);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("a line added after the quote stays in the cart when checkout commits", async () => {
  const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);

  const originalStartSession = mongoose.startSession;
  const hit = defer();
  const go = defer();
  let calls = 0;
  mongoose.startSession = function (...args) {
    calls += 1;
    const run = () => originalStartSession.apply(mongoose, args);
    if (calls === 1) {
      hit.resolve();
      return go.promise.then(run);
    }
    return run();
  };

  try {
    const pending = checkout(token, [], address._id);
    await hit.promise;
    await addToUserCart(token, secondProduct._id, 1);
    go.resolve();
    const response = await pending;
    assert.equal(response.status, 200, JSON.stringify(response.json));

    const order = await Order.findOne({ orderRef: response.json.data.orderRef });
    assert.deepEqual(order.items.map((item) => String(item.product)), [String(product._id)]);
    assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
    assert.equal((await Product.findById(secondProduct._id).select("stock")).stock, 5);
    const cart = await Cart.findOne({ user: user._id }).select("items");
    assert.equal(cart.items.length, 1);
    assert.equal(String(cart.items[0].product), String(secondProduct._id));
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("cart quantity rules reject fractional, zero, negative and non-numeric values", async () => {
  const { token, product } = await makeScenario({ price: 1000, stock: 5 });
  const invalid = [1.5, 0, -1, "abc", null, true, false];

  for (const quantity of invalid) {
    const response = await request(`/user/cart/${product._id}`, {
      method: "POST",
      token,
      body: { quantity },
    });
    assert.equal(response.status, 400, JSON.stringify(response.json));
    assert.equal(response.json.message, "Invalid quantity");
  }
  let cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.count, 0);

  await addToUserCart(token, product._id, 2);
  for (const quantity of invalid) {
    const response = await request(`/user/cart/${product._id}`, {
      method: "PATCH",
      token,
      body: { quantity },
    });
    assert.equal(response.status, 400, JSON.stringify(response.json));
    assert.equal(response.json.message, "Invalid quantity");
  }
  cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.items[0].quantity, 2);

  const session = `money-path-guest-qty-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  for (const quantity of invalid) {
    const response = await request(`/cart/${product._id}`, {
      method: "POST",
      session,
      body: { quantity },
    });
    assert.equal(response.status, 400, JSON.stringify(response.json));
    assert.equal(response.json.message, "Invalid quantity");
  }
  let guest = await request("/cart", { session });
  assert.equal(guest.json.data.count, 0);

  guest = await request(`/cart/${product._id}`, {
    method: "POST",
    session,
    body: { quantity: 2 },
  });
  assert.equal(guest.status, 200, JSON.stringify(guest.json));
  for (const quantity of invalid) {
    const response = await request(`/cart/${product._id}`, {
      method: "PATCH",
      session,
      body: { quantity },
    });
    assert.equal(response.status, 400, JSON.stringify(response.json));
    assert.equal(response.json.message, "Invalid quantity");
  }
  guest = await request("/cart", { session });
  assert.equal(guest.json.data.items[0].quantity, 2);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
});

test("a fractional guest line is reported as skipped and never ordered", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: { items: [{ product: product._id, quantity: 1.5 }] },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.skipped.length, 1);
  assert.equal(String(merged.json.data.skipped[0].productId), String(product._id));
  assert.equal(merged.json.data.skipped[0].reason, "Invalid quantity");
  assert.equal(merged.json.data.items.length, 0);

  const empty = await checkout(token, [], address._id);
  assert.equal(empty.status, 400, JSON.stringify(empty.json));
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
});

test("a cash-on-delivery-ineligible product can be quoted but COD checkout fails until re-enabled", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const coupon = await makeCoupon({ value: 100 });
  await addToUserCart(token, product._id, 1);
  await Product.updateOne({ _id: product._id }, { $set: { codEligible: false } });

  let quoted = await quote(token, [coupon.code], address._id);
  assert.equal(quoted.status, 200, JSON.stringify(quoted.json));
  assert.equal(quoted.json.data.total, 900);

  let placed = await checkout(token, [coupon.code], address._id);
  assert.equal(placed.status, 400, JSON.stringify(placed.json));
  assert.match(placed.json.message, new RegExp(product.name));
  assert.match(placed.json.message, /cash on delivery|COD/i);

  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 0);
  assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: user._id }), 0);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items.length, 1);

  await Product.updateOne({ _id: product._id }, { $set: { codEligible: true } });
  quoted = await quote(token, [coupon.code], address._id);
  assert.equal(quoted.status, 200, JSON.stringify(quoted.json));
  placed = await checkout(token, [coupon.code], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 1);
});

test("adding a product from an unlisted category fails until the category is re-activated", async () => {
  const { token, product } = await makeScenario({ price: 1000, stock: 5 });
  const category = await makeCategory();
  await Product.updateOne({ _id: product._id }, { $set: { category: category._id } });
  await categoryService.setCategoryStatus(String(category._id), "unlisted");

  let added = await request(`/user/cart/${product._id}`, {
    method: "POST",
    token,
    body: { quantity: 1 },
  });
  assert.equal(added.status, 404, JSON.stringify(added.json));
  assert.equal(added.json.message, "This product is not available");
  assert.equal(added.json.code, "PRODUCT_UNAVAILABLE");

  await categoryService.setCategoryStatus(String(category._id), "active");
  added = await request(`/user/cart/${product._id}`, {
    method: "POST",
    token,
    body: { quantity: 1 },
  });
  assert.equal(added.status, 200, JSON.stringify(added.json));
  assert.equal(added.json.data.count, 1);
});

test("a cash-on-delivery-ineligible cart line stays available and reports its COD flag", async () => {
  const { token, product } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);

  await Product.updateOne({ _id: product._id }, { $set: { codEligible: false } });
  let cart = await request("/user/cart", { token });
  assert.equal(cart.status, 200, JSON.stringify(cart.json));
  assert.equal(cart.json.data.items[0].available, true);
  assert.equal(cart.json.data.items[0].codEligible, false);

  await Product.updateOne({ _id: product._id }, { $set: { codEligible: true } });
  cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.items[0].available, true);
  assert.equal(cart.json.data.items[0].codEligible, true);
});

test("unlisting a category after add fails quote and checkout until re-enabled", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const category = await makeCategory();
  await Product.updateOne({ _id: product._id }, { $set: { category: category._id } });
  await addToUserCart(token, product._id, 1);
  await categoryService.setCategoryStatus(String(category._id), "unlisted");

  let quoted = await quote(token, [], address._id);
  assert.equal(quoted.status, 400, JSON.stringify(quoted.json));
  assert.match(quoted.json.message, new RegExp(product.name));

  let placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 400, JSON.stringify(placed.json));
  assert.match(placed.json.message, new RegExp(product.name));

  const detail = await request(`/products/${product._id}`);
  assert.equal(detail.status, 409);
  assert.equal(detail.json.code, "PRODUCT_UNAVAILABLE");
  const catalog = await request(`/products?search=${encodeURIComponent(product.name)}`);
  assert.equal(catalog.status, 200);
  assert.equal(
    catalog.json.products.some((row) => String(row._id) === String(product._id)),
    false,
  );
  const cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.items[0].available, false);

  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);

  await categoryService.setCategoryStatus(String(category._id), "active");
  quoted = await quote(token, [], address._id);
  assert.equal(quoted.status, 200, JSON.stringify(quoted.json));
  placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
});

test("an unlisted or merged product in the cart fails quote and checkout until restored", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);

  await Product.updateOne({ _id: product._id }, { $set: { status: "unlisted" } });
  let quoted = await quote(token, [], address._id);
  assert.equal(quoted.status, 400, JSON.stringify(quoted.json));
  assert.match(quoted.json.message, new RegExp(product.name));
  assert.match(quoted.json.message, /not available/i);
  let placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 400, JSON.stringify(placed.json));
  assert.match(placed.json.message, new RegExp(product.name));

  await Product.updateOne(
    { _id: product._id },
    { $set: { status: "active", mergedInto: new mongoose.Types.ObjectId() } },
  );
  quoted = await quote(token, [], address._id);
  assert.equal(quoted.status, 400, JSON.stringify(quoted.json));
  assert.match(quoted.json.message, new RegExp(product.name));
  placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 400, JSON.stringify(placed.json));

  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items.length, 1);

  await Product.updateOne({ _id: product._id }, { $set: { mergedInto: null } });
  placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
});

test("an unlisted option in the cart fails quote and checkout until restored", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 9 });
  const variants = await variantService.replaceVariants(product._id, [
    { storage: "128GB", mrp: 1000, price: 900, stock: 4 },
    { storage: "256GB", mrp: 1200, price: 1100, stock: 3 },
  ]);
  const chosen = variants.find((variant) => variant.label === "128GB");
  const added = await request(`/user/cart/${product._id}`, {
    method: "POST",
    token,
    body: { quantity: 1, variantId: chosen._id },
  });
  assert.equal(added.status, 200, JSON.stringify(added.json));

  await Variant.updateOne({ _id: chosen._id }, { $set: { status: "unlisted" } });
  let quoted = await quote(token, [], address._id);
  assert.equal(quoted.status, 400, JSON.stringify(quoted.json));
  assert.match(quoted.json.message, new RegExp(product.name));
  let placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 400, JSON.stringify(placed.json));
  assert.match(placed.json.message, new RegExp(product.name));

  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Variant.findById(chosen._id).select("stock")).stock, 4);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 7);

  await Variant.updateOne({ _id: chosen._id }, { $set: { status: "active" } });
  quoted = await quote(token, [], address._id);
  assert.equal(quoted.status, 200, JSON.stringify(quoted.json));
  placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal((await Variant.findById(chosen._id).select("stock")).stock, 3);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 6);
});

test("a guest cart with more than twenty lines merges every line", async () => {
  const { token } = await makeScenario({ price: 1000, stock: 5 });
  const products = [];
  for (let index = 0; index < 25; index += 1) {
    products.push(await makeProduct({ price: 1000, stock: 5 }));
  }
  const items = products.map((product) => ({ product: product._id, quantity: 1 }));
  const session = `money-path-merge25-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  await Cart.create({
    sessionId: session,
    items: items.map((item) => ({ product: item.product, quantity: item.quantity })),
  });

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: { items, sessionId: session },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.skipped.length, 0);
  assert.equal(merged.json.data.items.length, 25);
  assert.equal(merged.json.data.count, 25);
  assert.equal(await Cart.exists({ sessionId: session }), null);
});

test("a merge pulls each guest line as it lands so a retry cannot double quantities", async () => {
  const { token } = await makeScenario({ price: 1000, stock: 5 });
  const [first, second] = [await makeProduct(), await makeProduct()];
  const session = `money-path-retry-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  await Cart.create({
    sessionId: session,
    items: [
      { product: first._id, quantity: 2 },
      { product: second._id, quantity: 1 },
    ],
  });

  let merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: { items: [{ product: first._id, quantity: 2 }], sessionId: session },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.count, 2);
  assert.ok(await Cart.exists({ sessionId: session }), "guest cart with lines left must stay");

  merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: {
      items: [
        { product: first._id, quantity: 2 },
        { product: second._id, quantity: 1 },
      ],
      sessionId: session,
    },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.count, 3);
  assert.equal(
    merged.json.data.items.find((item) => String(item.productId) === String(first._id)).quantity,
    2,
  );
  assert.equal(
    merged.json.data.items.find((item) => String(item.productId) === String(second._id)).quantity,
    1,
  );
  assert.equal(merged.json.data.skipped.length, 0);
  assert.equal(await Cart.exists({ sessionId: session }), null);

  // Retrying the same body after the guest cart is gone adds nothing again.
  merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: {
      items: [
        { product: first._id, quantity: 2 },
        { product: second._id, quantity: 1 },
      ],
      sessionId: session,
    },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.count, 3);
});

test("a failed guest line is restored once and a retry does not add it again", async () => {
  const { token } = await makeScenario({ price: 1000, stock: 5 });
  const unavailable = await makeProduct({ stock: 0 });
  const session = `money-path-failed-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  await Cart.create({
    sessionId: session,
    items: [{ product: unavailable._id, quantity: 1 }],
  });
  const body = {
    items: [{ product: unavailable._id, quantity: 1 }],
    sessionId: session,
  };

  let merged = await request("/user/cart/merge", { method: "POST", token, body });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.skipped.length, 1);
  assert.equal(merged.json.data.count, 1);
  assert.equal(merged.json.data.items[0].available, false);
  assert.equal(await Cart.exists({ sessionId: session }), null);

  merged = await request("/user/cart/merge", { method: "POST", token, body });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.skipped.length, 0);
  assert.equal(merged.json.data.count, 1);
  assert.equal(merged.json.data.items.length, 1);
  assert.equal(merged.json.data.items[0].quantity, 1);
});

test("a merge reports an invalid-id guest line, pulls it, and deletes only an empty guest cart", async () => {
  const { token } = await makeScenario({ price: 1000, stock: 5 });
  const product = await makeProduct();
  const session = `money-path-badid-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  await Cart.create({
    sessionId: session,
    items: [{ product: product._id, quantity: 1 }],
  });

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: {
      items: [
        { product: "not-an-id", quantity: 1 },
        { product: product._id, quantity: 1 },
      ],
      sessionId: session,
    },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.skipped.length, 1);
  assert.equal(merged.json.data.skipped[0].productId, "not-an-id");
  assert.equal(merged.json.data.skipped[0].reason, "Invalid id");
  assert.equal(merged.json.data.count, 1);
  assert.equal(await Cart.exists({ sessionId: session }), null);
});

test("a merge reports one bad line once, restores it, and keeps the valid lines", async () => {
  const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
  const bad = await makeProduct({ price: 1000, stock: 0 });

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: {
      items: [
        { product: product._id, quantity: 2 },
        { product: secondProduct._id, quantity: 1 },
        { product: bad._id, quantity: 1 },
      ],
    },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.skipped.length, 1);
  assert.equal(String(merged.json.data.skipped[0].productId), String(bad._id));
  assert.match(merged.json.data.skipped[0].reason, /out of stock/i);
  assert.equal(merged.json.data.items.length, 3);
  assert.equal(merged.json.data.count, 4);
  const badLine = merged.json.data.items.find((item) => String(item.productId) === String(bad._id));
  assert.equal(badLine.available, false);

  const blocked = await checkout(token, [], address._id);
  assert.equal(blocked.status, 400, JSON.stringify(blocked.json));
  assert.match(blocked.json.message, new RegExp(bad.name));
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
  assert.equal((await Product.findById(secondProduct._id).select("stock")).stock, 5);

  await Product.updateOne({ _id: bad._id }, { $set: { stock: 5 } });
  const placed = await checkout(token, [], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal((await Product.findById(product._id).select("stock")).stock, 3);
  assert.equal((await Product.findById(secondProduct._id).select("stock")).stock, 4);
  assert.equal((await Product.findById(bad._id).select("stock")).stock, 4);
});

test("two coupon codes are refused on both quote and checkout", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const first = await makeCoupon({ value: 300, stackGroup: "catalog" });
  const second = await makeCoupon({ value: 300, stackGroup: "payment" });

  const quoted = await quote(token, [first.code, second.code], address._id);
  assert.equal(quoted.status, 400, JSON.stringify(quoted.json));
  assert.match(quoted.json.message, /only one coupon/i);

  const placed = await checkout(token, [first.code, second.code], address._id);
  assert.equal(placed.status, 400, JSON.stringify(placed.json));
  assert.match(placed.json.message, /only one coupon/i);
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal(await CouponUse.countDocuments({ user: user._id }), 0);
  for (const coupon of [first, second]) {
    assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 0);
  }
});

test("a single coupon discount is capped at the cart subtotal and consumed once", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);
  const coupon = await makeCoupon({ value: 1500 });

  const quoted = await quote(token, [coupon.code], address._id);
  assert.equal(quoted.status, 200, JSON.stringify(quoted.json));
  assert.equal(quoted.json.data.totalDiscount, 1000);
  assert.equal(quoted.json.data.total, 0);
  assert.deepEqual(quoted.json.data.discounts.map((row) => row.discount), [1000]);

  const placed = await checkout(token, [coupon.code], address._id);
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  const order = await Order.findOne({ orderRef: placed.json.data.orderRef });
  assert.deepEqual(order.discounts.map((row) => row.discount), [1000]);
  assert.equal(order.totalDiscount, 1000);
  assert.equal(await CouponUse.countDocuments({ orderRef: order.orderRef }), 1);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 1);
});

test("coupon null caps stay unlimited through validation, create and update", async () => {
  const { user } = await makeScenario();
  const code = `NULLCAP${nextSequence()}`;
  const body = {
    code,
    description: "Null cap coupon",
    type: "flat",
    value: 100,
    maxDiscount: null,
    minCartValue: null,
    maxUses: null,
    maxUsesPerUser: null,
    expiresAt: null,
    scope: "all",
    stackGroup: "catalog",
    isActive: true,
  };
  assert.deepEqual(validateCoupon(body), {});
  const created = await couponService.create(body, user._id);
  fixtureIds.coupons.push(created._id);
  assert.equal(created.maxDiscount, null);
  assert.equal(created.maxUses, null);
  assert.equal(created.maxUsesPerUser, null);

  const updated = await couponService.update(created._id, { ...body, maxUses: 2 });
  assert.equal(updated.maxUses, 2);
  assert.equal(updated.maxDiscount, null);
  assert.equal(updated.maxUsesPerUser, null);

  const cleared = await couponService.update(created._id, body);
  assert.equal(cleared.maxUses, null);
  assert.equal(cleared.maxUsesPerUser, null);
  assert.equal(cleared.maxDiscount, null);
});

test("coupon quote, applicable and checkout reject non-array codes with 400", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToUserCart(token, product._id, 1);

  for (const endpoint of ["/user/coupons/quote", "/user/checkout"]) {
    for (const codes of ["SAVE10", 123, null]) {
      const response = await request(endpoint, {
        method: "POST",
        token,
        body: { codes, addressId: address._id },
      });
      assert.equal(response.status, 400, JSON.stringify(response.json));
      assert.equal(response.json.message, messages.validation.codesInvalid);
    }
  }
  for (const codes of ["SAVE10", 123, null]) {
    const response = await request("/user/coupons/applicable", {
      method: "POST",
      token,
      body: { codes, addressId: address._id },
    });
    assert.equal(response.status, 400, JSON.stringify(response.json));
    assert.equal(response.json.message, messages.validation.codesInvalid);
  }

  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  const cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.count, 1);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
});

test("checkout aborts with 409 and no side effects when the quote drifts", async () => {
  const runWithDrift = async (mutate) => {
    const originalStartSession = mongoose.startSession;
    let calls = 0;
    mongoose.startSession = function (...args) {
      calls += 1;
      if (calls === 1) {
        mongoose.startSession = originalStartSession;
        return Promise.resolve(mutate()).then(() =>
          originalStartSession.apply(mongoose, args),
        );
      }
      return originalStartSession.apply(mongoose, args);
    };
    try {
      const response = await request("/user/checkout", {
        method: "POST",
        token: runWithDrift.token,
        body: { codes: runWithDrift.codes || [], addressId: runWithDrift.address._id },
      });
      return response;
    } finally {
      mongoose.startSession = originalStartSession;
    }
  };

  const assertUnchanged = async ({ user, token, product, coupon, quantity, couponUsed = 0 }) => {
    assert.equal(await Order.countDocuments({ user: user._id }), 0);
    assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
    if (coupon) {
      assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, couponUsed);
      assert.equal(await CouponUse.countDocuments({ user: user._id }), 0);
    }
    if (quantity !== undefined) {
      const cart = await request("/user/cart", { token });
      assert.equal(cart.json.data.count, quantity);
    }
  };

  // Product price changed between the checkout quote and commit.
  {
    const scenario = await makeScenario({ price: 1000, stock: 5 });
    const { token, product, address } = scenario;
    await addToUserCart(token, product._id, 2);
    runWithDrift.token = token;
    runWithDrift.address = address;
    const placed = await runWithDrift(() =>
      Product.updateOne({ _id: product._id }, { $set: { price: 1200 } }),
    );
    assert.equal(placed.status, 409, JSON.stringify(placed.json));
    assert.equal(placed.json.message, messages.coupon.cartChanged);
    await assertUnchanged({ ...scenario, quantity: 2 });
  }

  // A live discount window ends between quote and commit.
  {
    const scenario = await makeScenario({ price: 1000, stock: 5 });
    const { token, product, address } = scenario;
    await Product.updateOne(
      { _id: product._id },
      { $set: { discount: { type: "percent", value: 25, startsAt: null, endsAt: null } } },
    );
    await addToUserCart(token, product._id, 1);
    const quoted = await quote(token, [], address._id);
    assert.equal(quoted.json.data.total, 750);
    runWithDrift.token = token;
    runWithDrift.address = address;
    const placed = await runWithDrift(() =>
      Product.updateOne(
        { _id: product._id },
        { $set: { "discount.endsAt": new Date(Date.now() - 1000) } },
      ),
    );
    assert.equal(placed.status, 409, JSON.stringify(placed.json));
    assert.equal(placed.json.message, messages.coupon.cartChanged);
    await assertUnchanged({ ...scenario, quantity: 1 });
  }

  // Coupon deactivated between quote and commit.
  {
    const scenario = await makeScenario({ price: 1000, stock: 5 });
    const { token, product, address } = scenario;
    await addToUserCart(token, product._id, 1);
    const coupon = await makeCoupon({ value: 100 });
    const quoted = await quote(token, [coupon.code], address._id);
    assert.equal(quoted.json.data.totalDiscount, 100);
    runWithDrift.token = token;
    runWithDrift.address = address;
    runWithDrift.codes = [coupon.code];
    const placed = await runWithDrift(() =>
      Coupon.updateOne({ _id: coupon._id }, { $set: { isActive: false } }),
    );
    assert.equal(placed.status, 409, JSON.stringify(placed.json));
    assert.equal(placed.json.message, messages.coupon.cartChanged);
    await assertUnchanged({ ...scenario, coupon, quantity: 1 });
    runWithDrift.codes = null;
  }

  // Coupon exhausted by another checkout between quote and commit.
  {
    const scenario = await makeScenario({ price: 1000, stock: 5 });
    const { token, product, address } = scenario;
    await addToUserCart(token, product._id, 1);
    const coupon = await makeCoupon({ value: 100, maxUses: 1 });
    const quoted = await quote(token, [coupon.code], address._id);
    assert.equal(quoted.json.data.totalDiscount, 100);
    runWithDrift.token = token;
    runWithDrift.address = address;
    runWithDrift.codes = [coupon.code];
    const placed = await runWithDrift(() =>
      Coupon.updateOne({ _id: coupon._id }, { $set: { usedCount: 1 } }),
    );
    assert.equal(placed.status, 409, JSON.stringify(placed.json));
    assert.equal(placed.json.message, messages.coupon.cartChanged);
    await assertUnchanged({ ...scenario, coupon, quantity: 1, couponUsed: 1 });
    runWithDrift.codes = null;
  }

  // Address edited between quote and commit.
  {
    const scenario = await makeScenario({ price: 1000, stock: 5 });
    const { token, product, address } = scenario;
    await addToUserCart(token, product._id, 1);
    runWithDrift.token = token;
    runWithDrift.address = address;
    const placed = await runWithDrift(() =>
      Address.updateOne({ _id: address._id }, { $set: { city: "kochi" } }),
    );
    assert.equal(placed.status, 409, JSON.stringify(placed.json));
    assert.equal(placed.json.message, messages.coupon.cartChanged);
    await assertUnchanged({ ...scenario, quantity: 1 });
  }

  // A line added after the quote stays in the cart and is not ordered.
  {
    const { user, token, product, secondProduct, address } = await makeScenario({ price: 1000, stock: 5 });
    await addToUserCart(token, product._id, 1);
    const originalStartSession = mongoose.startSession;
    const hit = defer();
    const go = defer();
    let calls = 0;
    mongoose.startSession = function (...args) {
      calls += 1;
      const run = () => originalStartSession.apply(mongoose, args);
      if (calls === 1) {
        hit.resolve();
        return go.promise.then(run);
      }
      return run();
    };
    try {
      const pending = checkout(token, [], address._id);
      await hit.promise;
      await addToUserCart(token, secondProduct._id, 2);
      go.resolve();
      const placed = await pending;
      assert.equal(placed.status, 200, JSON.stringify(placed.json));
      const order = await Order.findOne({ user: user._id });
      assert.equal(order.items.length, 1);
      assert.equal(String(order.items[0].product), String(product._id));
      const cart = await request("/user/cart", { token });
      assert.equal(cart.json.data.items.length, 1);
      assert.equal(String(cart.json.data.items[0].productId), String(secondProduct._id));
      assert.equal(cart.json.data.count, 2);
    } finally {
      mongoose.startSession = originalStartSession;
    }
  }
});

test("ten concurrent first adds to one new guest session all land", async () => {
  const products = [];
  for (let index = 0; index < 10; index += 1) {
    products.push(await makeProduct({ price: 500, stock: 5 }));
  }
  const session = `money-path-first-add-${suffix}-${nextSequence()}`;
  guestSessions.push(session);

  const responses = await Promise.all(
    products.map((product) =>
      request(`/cart/${product._id}`, {
        method: "POST",
        session,
        body: { quantity: 1 },
      }),
    ),
  );
  for (const response of responses) {
    assert.equal(response.status, 200, JSON.stringify(response.json));
  }
  const cart = await request("/cart", { session });
  assert.equal(cart.status, 200, JSON.stringify(cart.json));
  assert.equal(cart.json.data.count, 10);
  assert.equal(cart.json.data.items.length, 10);
  assert.equal(new Set(cart.json.data.items.map((item) => String(item.productId))).size, 10);
  assert.equal(await Cart.countDocuments({ sessionId: session }), 1);
});

test("concurrent increments to one cart line lose no quantity", async () => {
  const { token, product } = await makeScenario({ price: 500, stock: 5 });
  await Product.updateOne({ _id: product._id }, { $set: { stock: 100 } });
  await addToUserCart(token, product._id, 1);

  const responses = await Promise.all(
    Array.from({ length: 9 }, () =>
      request(`/user/cart/${product._id}`, {
        method: "POST",
        token,
        body: { quantity: 1 },
      }),
    ),
  );
  for (const response of responses) {
    assert.equal(response.status, 200, JSON.stringify(response.json));
  }
  const cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.count, 10);
  assert.equal(cart.json.data.items.length, 1);
  assert.equal(cart.json.data.items[0].quantity, 10);
});

test("two concurrent guest merges add the DB line once", async () => {
  const { token, product } = await makeScenario({ price: 500, stock: 5 });
  const session = `money-path-merge-race-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  let response = await request(`/cart/${product._id}`, {
    method: "POST",
    session,
    body: { quantity: 2 },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));

  const body = {
    items: [{ product: product._id, quantity: 2 }],
    sessionId: session,
  };
  const results = await Promise.all([
    request("/user/cart/merge", { method: "POST", token, body }),
    request("/user/cart/merge", { method: "POST", token, body }),
  ]);
  for (const merged of results) {
    assert.equal(merged.status, 200, JSON.stringify(merged.json));
  }
  const cart = await request("/user/cart", { token });
  assert.equal(cart.json.data.items.length, 1);
  assert.equal(String(cart.json.data.items[0].productId), String(product._id));
  assert.equal(cart.json.data.items[0].quantity, 2);
  assert.equal(cart.json.data.count, 2);
  assert.equal(await Cart.exists({ sessionId: session }), null);
});

test("merge uses DB quantities and ignores client lines not in the guest cart", async () => {
  const { token, product } = await makeScenario({ price: 500, stock: 5 });
  const fake = await makeProduct({ price: 500, stock: 5 });
  const session = `money-path-merge-tamper-${suffix}-${nextSequence()}`;
  guestSessions.push(session);
  let response = await request(`/cart/${product._id}`, {
    method: "POST",
    session,
    body: { quantity: 2 },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));

  const merged = await request("/user/cart/merge", {
    method: "POST",
    token,
    body: {
      items: [
        { product: product._id, quantity: 9 },
        { product: fake._id, quantity: 3 },
      ],
      sessionId: session,
    },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.json));
  assert.equal(merged.json.data.count, 2);
  assert.equal(merged.json.data.items.length, 1);
  assert.equal(String(merged.json.data.items[0].productId), String(product._id));
  assert.equal(merged.json.data.items[0].quantity, 2);
  assert.equal(await Cart.exists({ sessionId: session }), null);
});

test("review JSON cannot inject image URLs or storage ids", async () => {
  const { user, token, product } = await makeScenario({ price: 1000, stock: 5 });
  const response = await request(`/user/reviews/${product._id}`, {
    method: "POST",
    token,
    body: {
      rating: 5,
      title: "Forged images",
      body: "This review body is long enough to pass validation.",
      images: [{ url: "https://evil.example/review.jpg", publicId: "evil-review" }],
    },
  });
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.equal(response.json.message, messages.review.imagesNotAllowed);
  assert.equal(await Review.exists({ product: product._id, user: user._id }), null);
});

test("multipart review uploads still attach server-saved review photos", async (t) => {
  const { user, token, product } = await makeScenario({ price: 1000, stock: 5 });
  let saved = 0;
  t.mock.method(imageStore, "save", async () => {
    saved += 1;
    return {
      url: `https://example.test/review-upload/${suffix}-${saved}.jpg`,
      publicId: `review-upload-${suffix}-${saved}`,
    };
  });

  const form = new FormData();
  form.append("rating", "5");
  form.append("title", "Uploaded photo");
  form.append("body", "A valid review body with a real multipart upload attached.");
  const jpeg = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .jpeg()
    .toBuffer();
  form.append("images", new Blob([jpeg], { type: "image/jpeg" }), "photo.jpg");
  const response = await fetch(`${baseUrl}/user/reviews/${product._id}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await response.json();
  assert.equal(response.status, 200, JSON.stringify(json));
  assert.equal(saved, 1);
  assert.equal(json.data.images.length, 1);
  assert.equal(json.data.images[0].publicId, `review-upload-${suffix}-1`);
  assert.ok(await Review.exists({ product: product._id, user: user._id }));
});
