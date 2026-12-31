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
const WalletTransaction = require("../src/models/walletTransactionModel");
const walletService = require("../src/services/walletService");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const fixtureIds = { users: [], products: [], coupons: [], addresses: [], categories: [] };

let server;
let baseUrl;
let defaultCategory;
let adminToken;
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

const makeUser = async () => {
  const n = nextSequence();
  const user = await User.create({
    name: "Wallet Test User",
    email: `wallet-${suffix}-${n}@samverse.test`,
    phone: "9876543210",
    passwordHash: "wallet-test-hash",
    role: "user",
    wishlist: [],
  });
  fixtureIds.users.push(user._id);

  const address = await Address.create({
    userId: user._id,
    name: "Wallet Test",
    label: "Home",
    address: "1 Test Street",
    city: "calicut",
    state: "kerala",
    pin: "673001",
    phone: "9876543210",
    isDefault: true,
  });
  fixtureIds.addresses.push(address._id);

  return { user, token: signToken(user), address };
};

const makeProduct = async ({ price = 1000, stock = 5 } = {}) => {
  const n = nextSequence();
  const product = await Product.create({
    name: `Wallet Product ${n}`,
    slug: `wallet-${suffix}-${n}`,
    description: "Disposable product created by the wallet test suite.",
    brand: "Samverse Test",
    category: defaultCategory._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/wallet/${suffix}-${n}-${index}.jpg`,
      publicId: `wallet-${suffix}-${n}-${index}`,
    })),
    mrp: price,
    price,
    stock,
    status: "active",
  });
  fixtureIds.products.push(product._id);
  return product;
};

const makeCoupon = async (overrides = {}) => {
  const n = nextSequence();
  const coupon = await Coupon.create({
    code: `WAL${n}${suffix.slice(-8)}`.toUpperCase().slice(0, 20),
    description: "Disposable wallet test coupon",
    type: "flat",
    value: 300,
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

const setBalance = (userId, amount) =>
  User.updateOne({ _id: userId }, { $set: { walletBalance: amount } });

const addToCart = async (token, productId, quantity = 1) => {
  const response = await request(`/user/cart/${productId}`, {
    method: "POST",
    token,
    body: { quantity },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
};

const walletPay = (token, { addressId, codes = [] } = {}) =>
  request("/user/payments/wallet/pay", {
    method: "POST",
    token,
    body: { addressId, codes },
  });

const walletOf = async (token) => {
  const response = await request("/user/wallet", { token });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  return response.json.data;
};

const advanceToDelivered = async (orderRef) => {
  for (const status of ["shipped", "out_for_delivery", "delivered"]) {
    const response = await request(`/admin/orders/${orderRef}/status`, {
      method: "PATCH",
      token: adminToken,
      body: { status },
    });
    assert.equal(response.status, 200, JSON.stringify(response.json));
  }
};

const makePaidOrder = async (user, product, overrides = {}) => {
  const n = nextSequence();
  const order = await Order.create({
    orderRef: `SV-WALLET-${suffix}-${n}`,
    user: user._id,
    status: "placed",
    statusHistory: [{ status: "placed", at: new Date() }],
    items: [
      {
        product: product._id,
        name: product.name,
        price: 900,
        quantity: 1,
        lineTotal: 900,
      },
    ],
    address: { name: "Wallet Test", city: "Kochi", state: "Kerala", pin: "682001" },
    subtotal: 900,
    totalDiscount: 0,
    total: 900,
    paymentMethod: "razorpay",
    paymentStatus: "paid",
    razorpayPaymentId: "pay_test_wallet",
    paidAt: new Date(),
    ...overrides,
  });
  return order;
};

const cleanupFixtures = async () => {
  if (mongoose.connection.readyState === 0) return;
  await Promise.allSettled([
    WalletTransaction.deleteMany({ user: { $in: fixtureIds.users } }),
    PaymentAttempt.deleteMany({ user: { $in: fixtureIds.users } }),
    CouponUse.deleteMany({ user: { $in: fixtureIds.users } }),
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

  await mongoose.connect(process.env.MONGO_URI);
  defaultCategory = await Category.create({
    name: `Wallet Category ${suffix}`,
    slug: `wallet-cat-${suffix}`,
    status: "active",
  });
  fixtureIds.categories.push(defaultCategory._id);

  const admin = await User.create({
    name: "Wallet Admin",
    email: `wallet-admin-${suffix}@samverse.test`,
    passwordHash: "wallet-test-hash",
    role: "admin",
    wishlist: [],
  });
  fixtureIds.users.push(admin._id);
  adminToken = signToken(admin);

  await Promise.all([
    User.init(),
    Product.init(),
    Cart.init(),
    Coupon.init(),
    CouponUse.init(),
    Address.init(),
    Order.init(),
    PaymentAttempt.init(),
    WalletTransaction.init(),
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

test("wallet summary requires sign in and starts empty", async () => {
  const anon = await request("/user/wallet");
  assert.equal(anon.status, 401);

  const { token } = await makeUser();
  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 0);
  assert.deepEqual(wallet.transactions, []);
});

test("paying from the wallet debits the balance, writes the ledger and places a paid order", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 600, stock: 4 });
  await addToCart(token, product._id, 1);
  await setBalance(user._id, 1000);

  const paid = await walletPay(token, { addressId: address._id });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  assert.equal(paid.json.data.paymentMethod, "wallet");
  assert.equal(paid.json.data.total, 600);
  assert.equal(paid.json.data.walletBalance, 400);
  assert.match(paid.json.data.orderRef, /^SV-/);

  const stored = await Order.findOne({ orderRef: paid.json.data.orderRef });
  assert.equal(stored.paymentMethod, "wallet");
  assert.equal(stored.paymentStatus, "paid");
  assert.ok(stored.paidAt instanceof Date);
  assert.equal(stored.refundedAmount, 0);

  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 400);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 3);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items.length, 0);

  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 400);
  assert.equal(wallet.transactions.length, 1);
  const entry = wallet.transactions[0];
  assert.equal(entry.type, "debit");
  assert.equal(entry.amount, 600);
  assert.equal(entry.balanceAfter, 400);
  assert.equal(entry.reason, "order_payment");
  assert.equal(entry.orderRef, stored.orderRef);

  const detail = await request(`/user/orders/${stored.orderRef}`, { token });
  assert.equal(detail.status, 200, JSON.stringify(detail.json));
  assert.equal(detail.json.data.paymentMethod, "wallet");
  assert.equal(detail.json.data.paymentStatus, "paid");
});

test("wallet pays for a cash-on-delivery-ineligible product", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 600, stock: 4 });
  await Product.updateOne({ _id: product._id }, { $set: { codEligible: false } });
  await addToCart(token, product._id, 1);
  await setBalance(user._id, 1000);

  const paid = await walletPay(token, { addressId: address._id });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  assert.equal(paid.json.data.paymentMethod, "wallet");
  assert.equal(paid.json.data.walletBalance, 400);

  const stored = await Order.findOne({ orderRef: paid.json.data.orderRef });
  assert.equal(stored.paymentMethod, "wallet");
  assert.equal(stored.paymentStatus, "paid");
  assert.equal((await Product.findById(product._id).select("stock")).stock, 3);
});

test("wallet payment with too little balance changes nothing", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 600, stock: 4 });
  await addToCart(token, product._id, 1);
  await setBalance(user._id, 500);

  const paid = await walletPay(token, { addressId: address._id });
  assert.equal(paid.status, 400, JSON.stringify(paid.json));
  assert.equal(paid.json.message, "Not enough wallet balance for this order.");

  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 500);
  assert.equal(await WalletTransaction.countDocuments({ user: user._id }), 0);
  assert.equal(await Order.countDocuments({ user: user._id }), 0);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 4);
  assert.equal((await Cart.findOne({ user: user._id }).select("items")).items.length, 1);
});

test("cancelling a wallet-paid order refunds the full amount once", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 750, stock: 3 });
  await addToCart(token, product._id, 1);
  await setBalance(user._id, 1000);

  const paid = await walletPay(token, { addressId: address._id });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  const { orderRef } = paid.json.data;
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 250);

  const cancelled = await request(`/user/orders/${orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "Ordered by mistake" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.status, "cancelled");
  assert.equal(cancelled.json.data.paymentStatus, "refunded");
  assert.equal(cancelled.json.data.refundedAmount, 750);

  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 1000);
  assert.equal(wallet.transactions.length, 2);
  const credit = wallet.transactions.find((entry) => entry.type === "credit");
  assert.equal(credit.amount, 750);
  assert.equal(credit.balanceAfter, 1000);
  assert.equal(credit.reason, "order_cancel_refund");
  assert.equal(credit.orderRef, orderRef);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 3);

  const again = await request(`/user/orders/${orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "Second try" },
  });
  assert.equal(again.status, 409);
  const after = await walletOf(token);
  assert.equal(after.balance, 1000);
  assert.equal(after.transactions.length, 2);
});

test("partial cancellation refunds the discounted share and the second cancellation settles the total", async () => {
  const { user, token, address } = await makeUser();
  const productA = await makeProduct({ price: 1000, stock: 5 });
  const productB = await makeProduct({ price: 2000, stock: 5 });
  const coupon = await makeCoupon({ value: 300 });
  await addToCart(token, productA._id, 1);
  await addToCart(token, productB._id, 1);
  await setBalance(user._id, 3000);

  const paid = await walletPay(token, { addressId: address._id, codes: [coupon.code] });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  const { orderRef } = paid.json.data;
  assert.equal(paid.json.data.total, 2700);
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 300);

  const first = await request(`/user/orders/${orderRef}/cancel`, {
    method: "POST",
    token,
    body: { itemIndexes: [0], reason: "Remove the cheaper one" },
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.data.status, "placed");
  assert.equal(first.json.data.paymentStatus, "paid");
  assert.equal(first.json.data.refundedAmount, 900);
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 1200);

  const second = await request(`/user/orders/${orderRef}/cancel`, {
    method: "POST",
    token,
    body: { itemIndexes: [1], reason: "Remove the rest too" },
  });
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.data.status, "cancelled");
  assert.equal(second.json.data.paymentStatus, "refunded");
  assert.equal(second.json.data.refundedAmount, 2700);

  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 3000);
  assert.equal(wallet.transactions.filter((entry) => entry.type === "debit").length, 1);
  const credits = wallet.transactions.filter((entry) => entry.type === "credit");
  assert.equal(credits.length, 2);
  assert.equal(credits[0].amount, 1800);
  assert.equal(credits[1].amount, 900);
  assert.equal((await Coupon.findById(coupon._id).select("usedCount")).usedCount, 0);
});

test("COD cancellation never credits the wallet, even if the request claims wallet payment", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 500, stock: 3 });
  await addToCart(token, product._id, 1);

  const placed = await request("/user/checkout", {
    method: "POST",
    token,
    body: { codes: [], addressId: address._id, paymentMethod: "wallet", paymentStatus: "paid" },
  });
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  const { orderRef } = placed.json.data;

  const stored = await Order.findOne({ orderRef });
  assert.equal(stored.paymentMethod, "cod");
  assert.equal(stored.paymentStatus, "pending");

  const cancelled = await request(`/user/orders/${orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "Changed mind" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.paymentStatus, "pending");
  assert.equal(cancelled.json.data.refundedAmount, 0);
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 0);
  assert.equal(await WalletTransaction.countDocuments({ user: user._id }), 0);
});

test("a Razorpay-paid order cancelled by the customer is refunded directly to the wallet", async () => {
  const { user, token } = await makeUser();
  const product = await makeProduct({ price: 900, stock: 2 });
  const order = await makePaidOrder(user, product);

  const cancelled = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "Found a better price" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.status, "cancelled");
  assert.equal(cancelled.json.data.paymentStatus, "refunded");
  assert.equal(cancelled.json.data.refundedAmount, 900);

  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 900);
  assert.equal(wallet.transactions.length, 1);
  assert.equal(wallet.transactions[0].reason, "order_cancel_refund");
  assert.equal(wallet.transactions[0].amount, 900);
  assert.equal((await Product.findById(product._id).select("stock")).stock, 3);
});

test("an admin cancellation of a paid order refunds the wallet", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 400, stock: 2 });
  await addToCart(token, product._id, 1);
  await setBalance(user._id, 400);
  const paid = await walletPay(token, { addressId: address._id });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  const { orderRef } = paid.json.data;

  const cancelled = await request(`/admin/orders/${orderRef}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "cancelled", reason: "Packing damaged the item" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.status, "cancelled");
  assert.equal(cancelled.json.data.paymentStatus, "refunded");
  assert.equal(cancelled.json.data.refundedAmount, 400);
  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 400);
  assert.equal(wallet.transactions.length, 2);
  assert.equal(wallet.transactions[0].type, "credit");
});

test("returned items are refunded to the wallet only after admin approval, once", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 550, stock: 2 });
  await addToCart(token, product._id, 1);
  await setBalance(user._id, 550);
  const paid = await walletPay(token, { addressId: address._id });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  const { orderRef } = paid.json.data;
  await advanceToDelivered(orderRef);
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 0);

  const requested = await request(`/user/orders/${orderRef}/return`, {
    method: "POST",
    token,
    body: { reason: "Damaged during shipping" },
  });
  assert.equal(requested.status, 200, JSON.stringify(requested.json));
  assert.equal(requested.json.data.items[0].status, "return_requested");
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 0);

  const rejected = await request(`/admin/orders/${orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "reject" },
  });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.json));
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 0);
  assert.equal((await Order.findOne({ orderRef })).paymentStatus, "paid");

  const requestedAgain = await request(`/user/orders/${orderRef}/return`, {
    method: "POST",
    token,
    body: { reason: "Damage confirmed on inspection" },
  });
  assert.equal(requestedAgain.status, 200, JSON.stringify(requestedAgain.json));

  const approved = await request(`/admin/orders/${orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "approve" },
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
  assert.equal(approved.json.data.status, "returned");
  assert.equal(approved.json.data.paymentStatus, "refunded");
  assert.equal(approved.json.data.refundedAmount, 550);

  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 550);
  const credit = wallet.transactions.find((entry) => entry.type === "credit");
  assert.equal(credit.amount, 550);
  assert.equal(credit.reason, "order_return_refund");
  assert.equal(credit.orderRef, orderRef);

  const repeat = await request(`/admin/orders/${orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "approve" },
  });
  assert.equal(repeat.status, 409);
  assert.equal((await User.findById(user._id).select("walletBalance")).walletBalance, 550);
  assert.equal(
    await WalletTransaction.countDocuments({ user: user._id, type: "credit" }),
    1,
  );
});

test("wallet credit and debit reject non-integer amounts", async () => {
  const { user } = await makeUser();
  const rejects = (err) => err.status === 400 && /whole number/.test(err.message);
  for (const amount of [10.5, 0, -5, NaN, Infinity]) {
    await assert.rejects(
      () => walletService.credit({ userId: user._id, amount, reason: "test" }),
      rejects,
    );
    await assert.rejects(
      () => walletService.debit({ userId: user._id, amount, reason: "test" }),
      rejects,
    );
  }
});

test("wallet debit can go negative only when allowNegative is set", async () => {
  const { user } = await makeUser();
  await assert.rejects(
    () =>
      walletService.debit({
        userId: user._id,
        amount: 300,
        reason: "referral_clawback",
        key: `neg-fail:${user._id}`,
      }),
    (err) => err.status === 400 && err.message === "Not enough wallet balance for this order.",
  );
  await assert.rejects(
    () =>
      walletService.debit({
        userId: new mongoose.Types.ObjectId(),
        amount: 300,
        reason: "referral_clawback",
        key: `neg-missing:${user._id}`,
        allowNegative: true,
      }),
    (err) => err.status === 404,
  );

  const balance = await walletService.debit({
    userId: user._id,
    amount: 300,
    reason: "referral_clawback",
    orderRef: "SV-NEG",
    note: "Referral reward reversed after refund",
    key: `neg-ok:${user._id}`,
    allowNegative: true,
  });
  assert.equal(balance, -300);
  const row = await WalletTransaction.findOne({ key: `neg-ok:${user._id}` }).lean();
  assert.equal(row.balanceAfter, -300);
  assert.equal(row.reason, "referral_clawback");
  assert.equal(row.orderRef, "SV-NEG");
});

test("a wallet order fully covered by a coupon is placed without touching the balance", async () => {
  const { user, token, address } = await makeUser();
  const product = await makeProduct({ price: 1000, stock: 2 });
  const coupon = await makeCoupon({ type: "flat", value: 1000 });
  await addToCart(token, product._id, 1);
  await setBalance(user._id, 500);

  const paid = await walletPay(token, { addressId: address._id, codes: [coupon.code] });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  assert.equal(paid.json.data.total, 0);

  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 500);
  assert.equal(wallet.transactions.length, 0);
});

test("a partial cancel followed by a return refunds exactly the order total", async () => {
  const { user, token, address } = await makeUser();
  const productA = await makeProduct({ price: 1000, stock: 3 });
  const productB = await makeProduct({ price: 2000, stock: 3 });
  const coupon = await makeCoupon({ value: 300 });
  await addToCart(token, productA._id, 1);
  await addToCart(token, productB._id, 1);
  await setBalance(user._id, 3000);
  const paid = await walletPay(token, { addressId: address._id, codes: [coupon.code] });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  const { orderRef } = paid.json.data;

  const cancelled = await request(`/user/orders/${orderRef}/cancel`, {
    method: "POST",
    token,
    body: { itemIndexes: [0], reason: "Remove the cheaper one" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  await advanceToDelivered(orderRef);

  const requested = await request(`/user/orders/${orderRef}/return`, {
    method: "POST",
    token,
    body: { itemIndexes: [1], reason: "Arrived with a cracked screen" },
  });
  assert.equal(requested.status, 200, JSON.stringify(requested.json));
  const approved = await request(`/admin/orders/${orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [1], decision: "approve" },
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
  assert.equal(approved.json.data.status, "returned");
  assert.equal(approved.json.data.paymentStatus, "refunded");
  assert.equal(approved.json.data.refundedAmount, 2700);

  const wallet = await walletOf(token);
  assert.equal(wallet.balance, 3000);
  const credits = wallet.transactions.filter((entry) => entry.type === "credit");
  assert.equal(credits.reduce((sum, entry) => sum + entry.amount, 0), 2700);
});
