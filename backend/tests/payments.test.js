const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const Address = require("../src/models/addressModel");
const Cart = require("../src/models/cartModel");
const Category = require("../src/models/categoryModel");
const Coupon = require("../src/models/couponModel");
const CouponUse = require("../src/models/couponUseModel");
const Order = require("../src/models/orderModel");
const PaymentAttempt = require("../src/models/paymentAttemptModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const fixtureIds = { users: [], products: [], coupons: [], addresses: [], categories: [] };
const attemptRefs = [];

let server;
let baseUrl;
let defaultCategory;
let sequence = 0;

const nextSequence = () => {
  sequence += 1;
  return sequence;
};

const request = async (pathname, { method = "GET", token, body } = {}) => {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
};

const makeScenario = async ({ price = 1000, stock = 5 } = {}) => {
  const n = nextSequence();
  const user = await User.create({
    name: "Payment Test User",
    email: `payment-${suffix}-${n}@samverse.test`,
    phone: "9876543210",
    passwordHash: "payment-test-hash",
    role: "user",
    wishlist: [],
  });
  fixtureIds.users.push(user._id);

  const product = await Product.create({
    name: `Payment Product ${n}`,
    slug: `payment-${suffix}-${n}`,
    description: "Disposable product created by the payments test suite.",
    brand: "Samverse Test",
    category: defaultCategory._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/payment/${suffix}-${n}-${index}.jpg`,
      publicId: `payment-${suffix}-${n}-${index}`,
    })),
    mrp: price,
    price,
    stock,
    status: "active",
  });
  fixtureIds.products.push(product._id);

  const address = await Address.create({
    userId: user._id,
    name: "Payment Test",
    label: "Home",
    address: "1 Test Street",
    city: "calicut",
    state: "kerala",
    pin: "673001",
    phone: "9876543210",
    isDefault: true,
  });
  fixtureIds.addresses.push(address._id);

  return { user, token: signToken(user), product, address };
};

const addToCart = async (token, productId, quantity = 1) => {
  const response = await request(`/user/cart/${productId}`, {
    method: "POST",
    token,
    body: { quantity },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
};

const makeCoupon = async (overrides = {}) => {
  const n = nextSequence();
  const coupon = await Coupon.create({
    code: `PAY${n}${suffix.slice(-8)}`.toUpperCase().slice(0, 20),
    description: "Disposable payment test coupon",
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

const createAttempt = async (token, { codes = [], addressId } = {}) => {
  const response = await request("/user/payments/razorpay/order", {
    method: "POST",
    token,
    body: { codes, addressId },
  });
  if (response.json?.data?.attemptRef) attemptRefs.push(response.json.data.attemptRef);
  return response;
};

const verify = (token, body) =>
  request("/user/payments/razorpay/verify", { method: "POST", token, body });

const withKeys = async (fn, fetchImpl) => {
  const oldId = process.env.RAZORPAY_KEY_ID;
  const oldSecret = process.env.RAZORPAY_KEY_SECRET;
  const oldFetch = global.fetch;
  process.env.RAZORPAY_KEY_ID = "rzp_test_fakeKey";
  process.env.RAZORPAY_KEY_SECRET = "fakeSecret";
  if (fetchImpl) global.fetch = fetchImpl;
  try {
    await fn();
  } finally {
    if (oldId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = oldId;
    if (oldSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = oldSecret;
    global.fetch = oldFetch;
  }
};

const cleanupFixtures = async () => {
  if (mongoose.connection.readyState === 0) return;
  await Promise.allSettled([
    PaymentAttempt.deleteMany({ attemptRef: { $in: attemptRefs } }),
    CouponUse.deleteMany({ coupon: { $in: fixtureIds.coupons } }),
    Cart.deleteMany({ user: { $in: fixtureIds.users } }),
    Coupon.deleteMany({ _id: { $in: fixtureIds.coupons } }),
    Order.deleteMany({ user: { $in: fixtureIds.users } }),
    Address.deleteMany({ userId: { $in: fixtureIds.users } }),
    Product.deleteMany({ _id: { $in: fixtureIds.products } }),
    Category.deleteMany({ _id: { $in: fixtureIds.categories } }),
    User.deleteMany({ _id: { $in: fixtureIds.users } }),
  ]);
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;

  await mongoose.connect(process.env.MONGO_URI);
  defaultCategory = await Category.create({
    name: `Payment Category ${suffix}`,
    slug: `payment-cat-${suffix}`,
    status: "active",
  });
  fixtureIds.categories.push(defaultCategory._id);
  await Promise.all([
    User.init(),
    Product.init(),
    Cart.init(),
    Coupon.init(),
    CouponUse.init(),
    Address.init(),
    Order.init(),
    PaymentAttempt.init(),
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

test("creating a payment order requires sign in", async () => {
  const { status } = await request("/user/payments/razorpay/order", {
    method: "POST",
    body: { codes: [], addressId: null },
  });
  assert.equal(status, 401);
});

test("simulator attempt quotes the cart without touching stock, coupon or cart", async () => {
  const { token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const coupon = await makeCoupon({ value: 150 });
  await addToCart(token, product._id, 2);

  const response = await createAttempt(token, {
    codes: [coupon.code.toLowerCase()],
    addressId: address._id,
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const data = response.json.data;
  assert.equal(data.mode, "simulator");
  assert.equal(data.amount, 1850);
  assert.equal(data.amountPaise, 185000);
  assert.match(data.razorpayOrderId, /^order_sim_/);
  assert.match(data.orderRef, /^SV-/);
  assert.equal(data.customer.name, "Payment Test User");
  assert.match(data.customer.email, /^payment-.*@samverse\.test$/);
  assert.equal(data.customer.phone, "9876543210");

  const attempt = await PaymentAttempt.findOne({ attemptRef: data.attemptRef });
  assert.ok(attempt);
  assert.equal(attempt.status, "created");
  assert.equal(attempt.amount, 1850);
  assert.deepEqual(attempt.codes, [coupon.code]);

  const storedProduct = await Product.findById(product._id).select("stock");
  const storedCoupon = await Coupon.findById(coupon._id).select("usedCount");
  const storedCart = await Cart.findOne({ user: attempt.user }).select("items");
  assert.equal(storedProduct.stock, 5);
  assert.equal(storedCoupon.usedCount, 0);
  assert.equal(storedCart.items.length, 1);
  assert.equal(await Order.countDocuments({ user: attempt.user }), 0);
});

test("simulated success creates a paid Razorpay order once and is idempotent", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  const coupon = await makeCoupon({ value: 200 });
  await addToCart(token, product._id, 1);

  const created = await createAttempt(token, { codes: [coupon.code], addressId: address._id });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const order = created.json.data;

  const verified = await verify(token, { attemptRef: order.attemptRef, outcome: "success" });
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  assert.equal(verified.json.data.paid, true);
  assert.equal(verified.json.data.orderRef, order.orderRef);
  assert.equal(verified.json.data.amount, 800);

  const stored = await Order.findOne({ orderRef: order.orderRef });
  assert.ok(stored);
  assert.equal(stored.paymentMethod, "razorpay");
  assert.equal(stored.paymentStatus, "paid");
  assert.equal(stored.razorpayOrderId, order.razorpayOrderId);
  assert.match(stored.razorpayPaymentId, /^pay_sim_/);
  assert.ok(stored.paidAt instanceof Date);
  assert.equal(stored.total, 800);

  assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 1);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items.length, 0);
  assert.equal((await PaymentAttempt.findOne({ attemptRef: order.attemptRef })).status, "paid");

  const again = await verify(token, { attemptRef: order.attemptRef, outcome: "success" });
  assert.equal(again.status, 200, JSON.stringify(again.json));
  assert.equal(again.json.data.paid, true);
  assert.equal(again.json.data.orderRef, order.orderRef);
  assert.equal(await Order.countDocuments({ user: user._id }), 1);

  const detail = await request(`/user/orders/${order.orderRef}`, { token });
  assert.equal(detail.status, 200, JSON.stringify(detail.json));
  assert.equal(detail.json.data.paymentMethod, "razorpay");
  assert.equal(detail.json.data.paymentStatus, "paid");
  assert.match(detail.json.data.razorpayPaymentId, /^pay_sim_/);
  assert.ok(detail.json.data.paidAt);
});

test("simulated success places a Razorpay order for a cash-on-delivery-ineligible product", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await Product.updateOne({ _id: product._id }, { $set: { codEligible: false } });
  await addToCart(token, product._id, 1);

  const created = await createAttempt(token, { addressId: address._id });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const order = created.json.data;

  const verified = await verify(token, { attemptRef: order.attemptRef, outcome: "success" });
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  assert.equal(verified.json.data.paid, true);
  assert.equal(verified.json.data.amount, 1000);

  const stored = await Order.findOne({ orderRef: order.orderRef });
  assert.ok(stored);
  assert.equal(stored.paymentMethod, "razorpay");
  assert.equal(stored.paymentStatus, "paid");
  assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
  assert.equal(await Cart.countDocuments({ user: user._id, "items.0": { $exists: true } }), 0);
});

test("simulated failure records the attempt and leaves cart, stock and coupons alone", async () => {
  const { user, token, product, address } = await makeScenario({ price: 500, stock: 3 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  assert.equal(created.status, 200, JSON.stringify(created.json));

  const verified = await verify(token, {
    attemptRef: created.json.data.attemptRef,
    outcome: "failure",
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  assert.equal(verified.json.data.paid, false);
  assert.equal(verified.json.data.status, "failed");

  const attempt = await PaymentAttempt.findOne({ attemptRef: created.json.data.attemptRef });
  assert.equal(attempt.status, "failed");
  assert.equal(attempt.failureReason, "Payment failed. Please try again.");
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 3);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items.length, 1);
});

test("cancelling an attempt records the reason and the owner can read it", async () => {
  const { token, product, address } = await makeScenario({ price: 500, stock: 3 });
  const other = await makeScenario({ price: 500, stock: 3 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  const { attemptRef } = created.json.data;

  const cancelled = await request("/user/payments/razorpay/cancel", {
    method: "POST",
    token,
    body: { attemptRef, reason: "Payment cancelled by shopper." },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.status, "failed");
  assert.equal(cancelled.json.data.failureReason, "Payment cancelled by shopper.");

  const read = await request(`/user/payments/razorpay/attempts/${attemptRef}`, { token });
  assert.equal(read.status, 200, JSON.stringify(read.json));
  assert.equal(read.json.data.attemptRef, attemptRef);
  assert.equal(read.json.data.amount, 500);
  assert.deepEqual(read.json.data.codes, []);
  assert.equal(read.json.data.addressId, String(address._id));

  const foreign = await request(`/user/payments/razorpay/attempts/${attemptRef}`, {
    token: other.token,
  });
  assert.equal(foreign.status, 404);
});

test("an expired attempt cannot be confirmed", async () => {
  const { user, token, product, address } = await makeScenario({ price: 500, stock: 3 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  const { attemptRef } = created.json.data;

  await PaymentAttempt.updateOne({ attemptRef }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  const verified = await verify(token, { attemptRef, outcome: "success" });
  assert.equal(verified.status, 400, JSON.stringify(verified.json));
  assert.match(verified.json.message, /expired/i);
  assert.equal((await PaymentAttempt.findOne({ attemptRef })).status, "expired");
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
});

test("a paid attempt is not placed if the cart total changed after quoting", async () => {
  const { user, token, product, address } = await makeScenario({ price: 1000, stock: 5 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  const order = created.json.data;

  await addToCart(token, product._id, 1);
  const verified = await verify(token, { attemptRef: order.attemptRef, outcome: "success" });
  assert.equal(verified.status, 409, JSON.stringify(verified.json));
  assert.equal(
    verified.json.message,
    "Payment was received but your order could not be placed. Please contact support.",
  );
  const attempt = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
  assert.equal(attempt.status, "paid_unplaced");
  assert.match(attempt.failureReason, /cart has changed/i);
  assert.match(attempt.razorpayPaymentId, /^pay_sim_/);
  assert.equal(attempt.processingAt, null);
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 5);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items[0].quantity, 2);

  const again = await verify(token, { attemptRef: order.attemptRef, outcome: "success" });
  assert.equal(again.status, 409, JSON.stringify(again.json));
  assert.equal(
    again.json.message,
    "Payment was received but your order could not be placed. Please contact support.",
  );
  const read = await request(`/user/payments/razorpay/attempts/${order.attemptRef}`, { token });
  assert.equal(read.status, 200, JSON.stringify(read.json));
  assert.equal(read.json.data.status, "paid_unplaced");
});

test("real key mode creates a gateway order and checks the HMAC signature", async () => {
  const { user, token, product, address } = await makeScenario({ price: 750, stock: 4 });
  await addToCart(token, product._id, 1);

  const originalFetch = global.fetch;
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    if (String(url).startsWith("https://api.razorpay.com/v1/")) {
      calls.push({ url: String(url), options });
      const body = options.body ? JSON.parse(options.body) : {};
      return new Response(
        JSON.stringify({ id: "order_test_fake123", amount: body.amount, currency: "INR" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return originalFetch(url, options);
  };

  await withKeys(async () => {
    const created = await createAttempt(token, { addressId: address._id });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    const order = created.json.data;
    assert.equal(order.mode, "test");
    assert.equal(order.keyId, "rzp_test_fakeKey");
    assert.equal(order.razorpayOrderId, "order_test_fake123");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.razorpay.com/v1/orders");
    assert.equal(calls[0].options.method, "POST");
    assert.equal(
      calls[0].options.headers.Authorization,
      `Basic ${Buffer.from("rzp_test_fakeKey:fakeSecret").toString("base64")}`,
    );
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      amount: 75000,
      currency: "INR",
      receipt: order.orderRef,
      notes: {
        attemptRef: order.attemptRef,
        orderRef: order.orderRef,
        userId: String(user._id),
      },
    });

    const bad = await verify(token, {
      attemptRef: order.attemptRef,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: "pay_test_fake456",
      razorpaySignature: "deadbeef",
    });
    assert.equal(bad.status, 400, JSON.stringify(bad.json));
    assert.equal(bad.json.message, "We could not verify this payment");

    const paymentId = "pay_test_fake456";
    const signature = crypto
      .createHmac("sha256", "fakeSecret")
      .update(`${order.razorpayOrderId}|${paymentId}`)
      .digest("hex");
    const good = await verify(token, {
      attemptRef: order.attemptRef,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
    });
    assert.equal(good.status, 200, JSON.stringify(good.json));
    assert.equal(good.json.data.paid, true);
    assert.equal(good.json.data.orderRef, order.orderRef);

    const stored = await Order.findOne({ orderRef: order.orderRef });
    assert.equal(stored.paymentMethod, "razorpay");
    assert.equal(stored.paymentStatus, "paid");
    assert.equal(stored.razorpayPaymentId, paymentId);
  }, fakeFetch);
});

test("real signatures must be 64 hex characters and a late capture still places the order", async () => {
  const { user, token, product, address } = await makeScenario({ price: 750, stock: 4 });
  await addToCart(token, product._id, 1);
  const realFetch = global.fetch;
  const fakeFetch = async (url, options = {}) => {
    if (String(url).startsWith("https://api.razorpay.com/v1/")) {
      const body = options.body ? JSON.parse(options.body) : {};
      return new Response(
        JSON.stringify({ id: "order_test_late1", amount: body.amount, currency: "INR" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return realFetch(url, options);
  };

  await withKeys(async () => {
    const created = await createAttempt(token, { addressId: address._id });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    const order = created.json.data;
    const paymentId = "pay_test_late1";
    const signature = crypto
      .createHmac("sha256", "fakeSecret")
      .update(`${order.razorpayOrderId}|${paymentId}`)
      .digest("hex");

    for (const bad of [
      { razorpayPaymentId: 12345, razorpaySignature: signature },
      { razorpayPaymentId: paymentId, razorpaySignature: "z".repeat(64) },
      { razorpayPaymentId: paymentId, razorpaySignature: signature.slice(0, 63) },
    ]) {
      const rejected = await verify(token, {
        attemptRef: order.attemptRef,
        razorpayOrderId: order.razorpayOrderId,
        ...bad,
      });
      assert.equal(rejected.status, 400, JSON.stringify(rejected.json));
      assert.equal(rejected.json.message, "We could not verify this payment");
    }
    const stillCreated = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
    assert.equal(stillCreated.status, "created");

    await PaymentAttempt.updateOne(
      { attemptRef: order.attemptRef },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    const paid = await verify(token, {
      attemptRef: order.attemptRef,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
    });
    assert.equal(paid.status, 200, JSON.stringify(paid.json));
    assert.equal(paid.json.data.paid, true);
    assert.equal(paid.json.data.orderRef, order.orderRef);
    const storedAttempt = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
    assert.equal(storedAttempt.status, "paid");
    assert.equal(storedAttempt.razorpayPaymentId, paymentId);
    assert.equal(await Order.countDocuments({ user: user._id }), 1);
    assert.equal((await Product.findById(product._id).select("stock")).stock, 3);
  }, fakeFetch);
});

test("live keys are refused and the simulator needs an explicit local opt-in", async () => {
  const { user, token, product, address } = await makeScenario({ price: 500, stock: 2 });
  await addToCart(token, product._id, 1);
  const oldId = process.env.RAZORPAY_KEY_ID;
  const oldSecret = process.env.RAZORPAY_KEY_SECRET;
  const oldNodeEnv = process.env.NODE_ENV;
  const oldSimulator = process.env.PAYMENT_SIMULATOR;
  try {
    process.env.RAZORPAY_KEY_ID = "rzp_live_fakeKey";
    process.env.RAZORPAY_KEY_SECRET = "fakeSecret";
    let created = await createAttempt(token, { addressId: address._id });
    assert.equal(created.status, 503, JSON.stringify(created.json));
    assert.match(created.json.message, /live online payments are not enabled/i);

    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    process.env.NODE_ENV = "staging";
    delete process.env.PAYMENT_SIMULATOR;
    created = await createAttempt(token, { addressId: address._id });
    assert.equal(created.status, 503, JSON.stringify(created.json));
    assert.match(created.json.message, /not configured yet/i);

    process.env.NODE_ENV = "production";
    process.env.PAYMENT_SIMULATOR = "true";
    created = await createAttempt(token, { addressId: address._id });
    assert.equal(created.status, 503, JSON.stringify(created.json));

    process.env.NODE_ENV = "staging";
    created = await createAttempt(token, { addressId: address._id });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.equal(created.json.data.mode, "simulator");
    assert.equal(await PaymentAttempt.countDocuments({ user: user._id }), 1);
    assert.equal(await Order.countDocuments({ user: user._id }), 0);
  } finally {
    if (oldId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = oldId;
    if (oldSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = oldSecret;
    process.env.NODE_ENV = oldNodeEnv;
    if (oldSimulator === undefined) delete process.env.PAYMENT_SIMULATOR;
    else process.env.PAYMENT_SIMULATOR = oldSimulator;
  }
});

test("verification refuses an attempt made in a different payment mode", async () => {
  const { user, token, product, address } = await makeScenario({ price: 500, stock: 2 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  const order = created.json.data;
  await PaymentAttempt.updateOne({ attemptRef: order.attemptRef }, { $set: { mode: "live" } });
  await withKeys(async () => {
    const verified = await verify(token, {
      attemptRef: order.attemptRef,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: "pay_test_mode",
      razorpaySignature: "a".repeat(64),
    });
    assert.equal(verified.status, 503, JSON.stringify(verified.json));
    assert.match(verified.json.message, /not configured correctly/i);
  });
  const attempt = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
  assert.equal(attempt.status, "created");
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
});

test("a verified simulator attempt cannot be retried where the simulator is disabled", async () => {
  const { user, token, product, address } = await makeScenario({ price: 500, stock: 2 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  const order = created.json.data;
  const past = new Date(Date.now() - 5 * 60 * 1000);
  await PaymentAttempt.updateOne(
    { attemptRef: order.attemptRef },
    {
      $set: {
        status: "processing",
        razorpayPaymentId: "pay_sim_legacy_prod",
        signatureVerifiedAt: past,
        processingAt: past,
      },
    },
  );
  const oldId = process.env.RAZORPAY_KEY_ID;
  const oldSecret = process.env.RAZORPAY_KEY_SECRET;
  const oldNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    process.env.RAZORPAY_KEY_ID = "rzp_test_fakeKey";
    process.env.RAZORPAY_KEY_SECRET = "fakeSecret";
    const verified = await verify(token, { attemptRef: order.attemptRef });
    assert.equal(verified.status, 503, JSON.stringify(verified.json));
    assert.match(verified.json.message, /not configured correctly/i);
  } finally {
    if (oldId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = oldId;
    if (oldSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = oldSecret;
    process.env.NODE_ENV = oldNodeEnv;
  }
  const attempt = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
  assert.equal(attempt.status, "processing");
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
});

test("a transient placement failure stays retryable after the processing lease", async () => {
  const { user, token, product, address } = await makeScenario({ price: 600, stock: 2 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  const order = created.json.data;

  const couponService = require("../src/services/couponService");
  const realCheckout = couponService.checkout;
  let attempts = 0;
  couponService.checkout = async () => {
    attempts += 1;
    const err = new Error("database unavailable");
    err.status = 503;
    throw err;
  };
  try {
    const first = await verify(token, { attemptRef: order.attemptRef, outcome: "success" });
    assert.equal(first.status, 409, JSON.stringify(first.json));
    assert.match(first.json.message, /could not confirm your payment yet/i);
    const stored = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
    assert.equal(stored.status, "processing");
    assert.ok(stored.processingAt instanceof Date);
    assert.ok(stored.signatureVerifiedAt instanceof Date);
    assert.equal(await Order.countDocuments({ user: user._id }), 0);

    const concurrent = await verify(token, { attemptRef: order.attemptRef, outcome: "success" });
    assert.equal(concurrent.status, 409, JSON.stringify(concurrent.json));
    assert.match(concurrent.json.message, /already being confirmed/i);
    assert.equal(attempts, 1);
  } finally {
    couponService.checkout = realCheckout;
  }

  const beforeRetry = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
  const paymentId = beforeRetry.razorpayPaymentId;
  await PaymentAttempt.updateOne(
    { attemptRef: order.attemptRef },
    { $set: { processingAt: new Date(Date.now() - 5 * 60 * 1000) } },
  );
  // The recorded payment was already verified, so the retry needs no proof.
  const retried = await verify(token, { attemptRef: order.attemptRef });
  assert.equal(retried.status, 200, JSON.stringify(retried.json));
  assert.equal(retried.json.data.paid, true);
  assert.equal(retried.json.data.orderRef, order.orderRef);
  const stored = await PaymentAttempt.findOne({ attemptRef: order.attemptRef });
  assert.equal(stored.status, "paid");
  assert.equal(stored.razorpayPaymentId, paymentId);
  assert.equal(await Order.countDocuments({ user: user._id }), 1);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 1);
});

test("a stale worker cannot overwrite an attempt another worker reclaimed or paid", async () => {
  const couponService = require("../src/services/couponService");
  const realCheckout = couponService.checkout;

  // Late 4xx from a worker whose lease was reclaimed: the attempt must stay
  // processing instead of being marked paid_unplaced.
  const first = await makeScenario({ price: 600, stock: 2 });
  await addToCart(first.token, first.product._id, 1);
  const firstOrder = (await createAttempt(first.token, { addressId: first.address._id })).json.data;
  couponService.checkout = async () => {
    await PaymentAttempt.updateOne(
      { attemptRef: firstOrder.attemptRef },
      { $set: { processingAt: new Date(Date.now() - 1000) } },
    );
    const err = new Error("Your cart has changed.");
    err.status = 409;
    throw err;
  };
  try {
    const stale = await verify(first.token, {
      attemptRef: firstOrder.attemptRef,
      outcome: "success",
    });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    assert.match(stale.json.message, /already being confirmed/i);
    const attempt = await PaymentAttempt.findOne({ attemptRef: firstOrder.attemptRef });
    assert.equal(attempt.status, "processing");
    assert.equal(attempt.failureReason, "");
  } finally {
    couponService.checkout = realCheckout;
  }

  // A stale worker whose position was already paid returns the paid outcome.
  const second = await makeScenario({ price: 600, stock: 2 });
  await addToCart(second.token, second.product._id, 1);
  const secondOrder = (await createAttempt(second.token, { addressId: second.address._id })).json.data;
  couponService.checkout = async () => {
    await PaymentAttempt.updateOne(
      { attemptRef: secondOrder.attemptRef },
      { $set: { status: "paid", processingAt: null, paidAt: new Date() } },
    );
    throw new Error("Payment attempt is no longer in progress");
  };
  try {
    const stale = await verify(second.token, {
      attemptRef: secondOrder.attemptRef,
      outcome: "success",
    });
    assert.equal(stale.status, 200, JSON.stringify(stale.json));
    assert.equal(stale.json.data.paid, true);
    assert.equal(stale.json.data.orderRef, secondOrder.orderRef);
    const attempt = await PaymentAttempt.findOne({ attemptRef: secondOrder.attemptRef });
    assert.equal(attempt.status, "paid");
  } finally {
    couponService.checkout = realCheckout;
  }
});

test("a simulator failure outcome cannot regress a stale processing attempt", async () => {
  const { token, product, address } = await makeScenario({ price: 500, stock: 2 });
  await addToCart(token, product._id, 1);
  const created = await createAttempt(token, { addressId: address._id });
  const { attemptRef } = created.json.data;
  await PaymentAttempt.updateOne(
    { attemptRef },
    {
      $set: {
        status: "processing",
        razorpayPaymentId: "pay_sim_legacy",
        processingAt: new Date(Date.now() - 5 * 60 * 1000),
        signatureVerifiedAt: null,
      },
    },
  );

  const failed = await verify(token, { attemptRef, outcome: "failure" });
  assert.equal(failed.status, 409, JSON.stringify(failed.json));
  assert.match(failed.json.message, /already being confirmed/i);
  const attempt = await PaymentAttempt.findOne({ attemptRef });
  assert.equal(attempt.status, "processing");
  assert.equal(attempt.failureReason, "");
  assert.equal(attempt.razorpayPaymentId, "pay_sim_legacy");
});
