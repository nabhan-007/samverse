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
const Offer = require("../src/models/offerModel");
const Order = require("../src/models/orderModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const Variant = require("../src/models/variantModel");
const WalletTransaction = require("../src/models/walletTransactionModel");
const pricing = require("../src/utils/pricing");
const couponService = require("../src/services/couponService");
const orderService = require("../src/services/orderService");
const mailer = require("../src/utils/mailer");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const fixtureIds = {
  users: [],
  products: [],
  categories: [],
  offers: [],
  addresses: [],
  coupons: [],
};

let server;
let baseUrl;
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

const makeCategory = async () => {
  const n = nextSequence();
  const category = await Category.create({
    name: `Offer Category ${suffix}-${n}`,
    slug: `offer-cat-${suffix}-${n}`,
    status: "active",
  });
  fixtureIds.categories.push(category._id);
  return category;
};

const makeProduct = async (category, { price = 1500, mrp = 2000, stock = 5 } = {}) => {
  const n = nextSequence();
  const product = await Product.create({
    name: `Offer Product ${suffix}-${n}`,
    slug: `offer-product-${suffix}-${n}`,
    description: "Disposable product created by the offers test suite.",
    brand: "Samverse Test",
    category: category._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/offer/${suffix}-${n}-${index}.jpg`,
      publicId: `offer-${suffix}-${n}-${index}`,
    })),
    mrp,
    price,
    stock,
    status: "active",
  });
  fixtureIds.products.push(product._id);
  return product;
};

const makeVariant = async (product, { price = product.price, mrp = product.mrp, stock = product.stock } = {}) => {
  const n = nextSequence();
  return Variant.create({
    product: product._id,
    sku: `offer-sku-${suffix}-${n}`,
    attributes: { storage: "128GB", colour: "Black", colourHex: "#111111" },
    mrp,
    price,
    stock,
    isDefault: true,
    status: "active",
  });
};

const makeUser = async () => {
  const n = nextSequence();
  const user = await User.create({
    name: "Offer Test User",
    email: `offer-${suffix}-${n}@samverse.test`,
    phone: "9876543210",
    passwordHash: "offer-test-hash",
    role: "user",
    wishlist: [],
  });
  fixtureIds.users.push(user._id);

  const address = await Address.create({
    userId: user._id,
    name: "Offer Test",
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

const createOffer = async (body) => {
  const response = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body,
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  fixtureIds.offers.push(response.json.data._id);
  return response.json.data;
};

const addToCart = async (token, productId, quantity = 1) => {
  const response = await request(`/user/cart/${productId}`, {
    method: "POST",
    token,
    body: { quantity },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
};

const placeOrder = async (userId, token, { paid = true, price = 500 } = {}) => {
  const address = await Address.create({
    userId,
    name: "Offer Order Test",
    label: "Home",
    address: "1 Test Street",
    city: "calicut",
    state: "kerala",
    pin: "673001",
    phone: "9876543210",
    isDefault: true,
  });
  fixtureIds.addresses.push(address._id);
  const category = await makeCategory();
  const product = await makeProduct(category, { price, stock: 5 });
  await addToCart(token, product._id);
  return couponService.checkout(
    userId,
    { addressId: address._id, codes: [] },
    paid
      ? { paymentStatus: "paid", paymentMethod: "razorpay" }
      : { paymentStatus: "pending", paymentMethod: "cod" },
  );
};

const detailOf = async (product) => {
  const response = await request(`/products/${product._id}`);
  assert.equal(response.status, 200, JSON.stringify(response.json));
  return response.json.product;
};

const cleanupFixtures = async () => {
  if (mongoose.connection.readyState === 0) return;
  await Promise.allSettled([
    WalletTransaction.deleteMany({ user: { $in: fixtureIds.users } }),
    CouponUse.deleteMany({ coupon: { $in: fixtureIds.coupons } }),
    Coupon.deleteMany({ _id: { $in: fixtureIds.coupons } }),
    Cart.deleteMany({ user: { $in: fixtureIds.users } }),
    Order.deleteMany({ user: { $in: fixtureIds.users } }),
    Address.deleteMany({ _id: { $in: fixtureIds.addresses } }),
    Offer.deleteMany({ _id: { $in: fixtureIds.offers } }),
    Variant.deleteMany({ product: { $in: fixtureIds.products } }),
    Product.deleteMany({ _id: { $in: fixtureIds.products } }),
    Category.deleteMany({ _id: { $in: fixtureIds.categories } }),
    User.deleteMany({ _id: { $in: fixtureIds.users } }),
  ]);
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([Offer.init(), Product.init(), Variant.init(), User.init(), Cart.init()]);

  const admin = await User.create({
    name: "Offer Admin",
    email: `offer-admin-${suffix}@samverse.test`,
    passwordHash: "offer-test-hash",
    role: "admin",
    wishlist: [],
  });
  fixtureIds.users.push(admin._id);
  adminToken = signToken(admin);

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

test("admin offer CRUD validates inputs and keeps referral credentials", async () => {
  const category = await makeCategory();
  const product = await makeProduct(category);

  const denied = await request("/admin/offers", {
    method: "POST",
    token: signToken((await makeUser()).user),
    body: { scope: "product", title: "Nope", product: String(product._id), value: 10 },
  });
  assert.equal(denied.status, 403);

  const badScope = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "store", title: "Bad", value: 10 },
  });
  assert.equal(badScope.status, 400);

  const badPercent = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "category", title: "Too big", category: String(category._id), type: "percent", value: 150 },
  });
  assert.equal(badPercent.status, 400);

  const badDates = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: {
      scope: "product",
      title: "Backwards",
      product: String(product._id),
      value: 10,
      startsAt: "2026-12-20",
      endsAt: "2026-12-01",
    },
  });
  assert.equal(badDates.status, 400);

  const badProduct = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "product", title: "Ghost", product: "0123456789abcdef01234567", value: 10 },
  });
  assert.equal(badProduct.status, 404);

  const badReward = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "referral", title: "Reward", value: 10.5 },
  });
  assert.equal(badReward.status, 400);

  const tooMuch = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "referral", title: "Too generous", value: 5001 },
  });
  assert.equal(tooMuch.status, 400);

  const badMaxUses = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "referral", title: "Bad cap", value: 100, maxUses: 1.5 },
  });
  assert.equal(badMaxUses.status, 400);

  const badFlat = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "product", title: "Fractional flat", product: String(product._id), type: "flat", value: 10.5 },
  });
  assert.equal(badFlat.status, 400);

  // Two offers without a referral code must not collide on the sparse index.
  const noCodeA = await createOffer({ scope: "category", title: "No code A", category: String(category._id), value: 5 });
  const noCodeB = await createOffer({ scope: "category", title: "No code B", category: String(category._id), value: 6 });
  assert.ok(noCodeA._id && noCodeB._id);
  await request(`/admin/offers/${noCodeA._id}`, { method: "DELETE", token: adminToken });
  await request(`/admin/offers/${noCodeB._id}`, { method: "DELETE", token: adminToken });

  const code = `INV-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "Invite a friend",
    description: "Wallet reward",
    value: 250,
    code,
    isActive: true,
  });
  assert.equal(referral.code, code);
  assert.match(referral.token, /^[0-9a-f]{32}$/);
  assert.equal(referral.status, "live");

  const duplicate = await request("/admin/offers", {
    method: "POST",
    token: adminToken,
    body: { scope: "referral", title: "Duplicate", value: 100, code },
  });
  assert.equal(duplicate.status, 409);

  // Duplicate referral code edits map to 409 instead of a raw write error.
  const otherReferral = await createOffer({
    scope: "referral",
    title: "Second invite",
    value: 100,
    code: `INV2-${suffix.slice(0, 7).toUpperCase()}`,
  });
  const duplicateEdit = await request(`/admin/offers/${otherReferral._id}`, {
    method: "PATCH",
    token: adminToken,
    body: { code },
  });
  assert.equal(duplicateEdit.status, 409);
  assert.equal((await Offer.findById(otherReferral._id).lean()).code.startsWith("INV2-"), true);
  await request(`/admin/offers/${otherReferral._id}`, { method: "DELETE", token: adminToken });

  const productOffer = await createOffer({
    scope: "product",
    title: "Product festival",
    product: String(product._id),
    type: "percent",
    value: 10,
  });
  assert.equal(productOffer.product._id, String(product._id));
  assert.equal(productOffer.product.name, product.name);

  const updated = await request(`/admin/offers/${productOffer._id}`, {
    method: "PATCH",
    token: adminToken,
    body: {
      scope: "product",
      title: "Product festival plus",
      product: String(product._id),
      type: "flat",
      value: 200,
      isActive: true,
    },
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.json));
  assert.equal(updated.json.data.title, "Product festival plus");
  assert.equal(updated.json.data.type, "flat");
  assert.equal(updated.json.data.value, 200);

  const toggled = await request(`/admin/offers/${productOffer._id}/toggle`, {
    method: "PATCH",
    token: adminToken,
  });
  assert.equal(toggled.status, 200);
  assert.equal(toggled.json.data.isActive, false);
  assert.equal(toggled.json.data.status, "inactive");

  const listed = await request("/admin/offers?scope=referral", { token: adminToken });
  assert.equal(listed.status, 200);
  assert.ok(listed.json.data.every((offer) => offer.scope === "referral"));
  assert.ok(listed.json.data.some((offer) => offer._id === referral._id));

  const removed = await request(`/admin/offers/${productOffer._id}`, {
    method: "DELETE",
    token: adminToken,
  });
  assert.equal(removed.status, 200);
  assert.equal(await Offer.findById(productOffer._id), null);
});

test("catalog, cart and checkout apply the largest product or category offer", async () => {
  const category = await makeCategory();
  const product = await makeProduct(category, { price: 1500, mrp: 2000 });
  const variant = await makeVariant(product);

  const productOffer = await createOffer({
    scope: "product",
    title: "Product 10%",
    product: String(product._id),
    type: "percent",
    value: 10,
  });
  const categoryOffer = await createOffer({
    scope: "category",
    title: "Category 20%",
    category: String(category._id),
    type: "percent",
    value: 20,
  });

  // 20% off 1500 = 1200 beats 10% off 1500 = 1350.
  let detail = await detailOf(product);
  assert.equal(detail.price, 1200);
  assert.equal(detail.variants[0].price, 1200);
  assert.equal(detail.discountPercent, 40);

  const list = await request(`/products?category=${category.slug}`);
  assert.equal(list.status, 200);
  const listed = list.json.products.find((row) => row._id === String(product._id));
  assert.equal(listed.price, 1200);
  assert.equal(listed.variants[0].price, 1200);

  // Lower the category offer to 5% (1425): the product's 10% (1350) now wins.
  const lowered = await request(`/admin/offers/${categoryOffer._id}`, {
    method: "PATCH",
    token: adminToken,
    body: {
      scope: "category",
      title: "Category 5%",
      category: String(category._id),
      type: "percent",
      value: 5,
      isActive: true,
    },
  });
  assert.equal(lowered.status, 200, JSON.stringify(lowered.json));
  detail = await detailOf(product);
  assert.equal(detail.price, 1350);
  assert.equal(detail.variants[0].price, 1350);

  // A flat category offer can beat the product percentage.
  await request(`/admin/offers/${categoryOffer._id}`, {
    method: "PATCH",
    token: adminToken,
    body: {
      scope: "category",
      title: "Category flat",
      category: String(category._id),
      type: "flat",
      value: 400,
      isActive: true,
    },
  });
  detail = await detailOf(product);
  assert.equal(detail.price, 1100);

  // Turn the category offer off: the product offer applies alone.
  await request(`/admin/offers/${categoryOffer._id}/toggle`, {
    method: "PATCH",
    token: adminToken,
  });
  detail = await detailOf(product);
  assert.equal(detail.price, 1350);

  // Disabled product offer too: base price is back.
  await request(`/admin/offers/${productOffer._id}/toggle`, {
    method: "PATCH",
    token: adminToken,
  });
  detail = await detailOf(product);
  assert.equal(detail.price, 1500);

  await request(`/admin/offers/${productOffer._id}/toggle`, {
    method: "PATCH",
    token: adminToken,
  });

  const { token, address } = await makeUser();
  const added = await request(`/user/cart/${product._id}`, {
    method: "POST",
    token,
    body: { quantity: 1, variantId: String(variant._id) },
  });
  assert.equal(added.status, 200, JSON.stringify(added.json));
  assert.equal(added.json.data.items[0].price, 1350);
  assert.equal(added.json.data.subtotal, 1350);

  const quote = await request("/user/coupons/quote", {
    method: "POST",
    token,
    body: { addressId: String(address._id), codes: [] },
  });
  assert.equal(quote.status, 200, JSON.stringify(quote.json));
  assert.equal(quote.json.data.subtotal, 1350);
  assert.equal(quote.json.data.total, 1350);

  const placed = await request("/user/checkout", {
    method: "POST",
    token,
    body: { addressId: String(address._id), codes: [], paymentMethod: "cod" },
  });
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal(placed.json.data.total, 1350);
  assert.equal(placed.json.data.items[0].price, 1350);
});

test("expired, future and inactive offers do not change the price", async () => {
  const category = await makeCategory();
  const product = await makeProduct(category, { price: 1000, mrp: 1000 });

  const expired = await createOffer({
    scope: "product",
    title: "Expired",
    product: String(product._id),
    type: "percent",
    value: 50,
    endsAt: "2020-01-01",
  });
  const future = await createOffer({
    scope: "category",
    title: "Future",
    category: String(category._id),
    type: "percent",
    value: 40,
    startsAt: "2099-01-01",
  });
  const inactive = await createOffer({
    scope: "product",
    title: "Inactive",
    product: String(product._id),
    type: "percent",
    value: 30,
    isActive: false,
  });
  assert.equal(expired.status, "expired");
  assert.equal(future.status, "scheduled");
  assert.equal(inactive.status, "inactive");

  const detail = await detailOf(product);
  assert.equal(detail.price, 1000);
});

test("catalog price sort and range filter use offer-adjusted prices", async () => {
  const category = await makeCategory();
  const cheapBase = await makeProduct(category, { price: 900, mrp: 1000 });
  const expensiveBase = await makeProduct(category, { price: 1000, mrp: 1000 });
  await createOffer({
    scope: "product",
    title: "Half off",
    product: String(expensiveBase._id),
    type: "percent",
    value: 50,
  });

  const sorted = await request(`/products?category=${category.slug}&sort=price_asc`);
  assert.equal(sorted.status, 200);
  assert.deepEqual(
    sorted.json.products.map((row) => row._id),
    [String(expensiveBase._id), String(cheapBase._id)],
  );
  assert.equal(sorted.json.products[0].price, 500);

  const filtered = await request(`/products?category=${category.slug}&minPrice=600`);
  assert.equal(filtered.status, 200);
  assert.deepEqual(
    filtered.json.products.map((row) => row._id),
    [String(cheapBase._id)],
  );
});

test("referral offers resolve by token or code and reward the first paid order", async (t) => {
  const codes = [];
  t.mock.method(mailer, "sendOtpMail", async (to, code) => {
    codes.push({ to, code });
  });
  const code = `REF-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "Friend reward",
    description: "Welcome gift",
    value: 300,
    code,
  });

  const byToken = await request(`/user/auth/referral/${referral.token}`);
  assert.equal(byToken.status, 200, JSON.stringify(byToken.json));
  assert.equal(byToken.json.data.code, code);
  assert.equal(byToken.json.data.value, 300);

  const byCode = await request(`/user/auth/referral/${code.toLowerCase()}`);
  assert.equal(byCode.status, 200);
  assert.equal(byCode.json.data.title, "Friend reward");

  const unknown = await request("/user/auth/referral/NOPE-1234");
  assert.equal(unknown.status, 404);

  const email = `referred-${suffix}@samverse.test`;
  const password = "ReferralPass1";
  const registered = await request("/user/auth/register", {
    method: "POST",
    body: {
      name: "Referred Friend",
      email,
      phone: "9876543210",
      password,
      confirmPassword: password,
      referral: referral.token,
    },
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.json));
  const otp = codes.find((entry) => entry.to === email);
  assert.ok(otp, "expected a signup OTP mail");

  const verified = await request("/user/auth/verifyotp", {
    method: "POST",
    body: { email, code: otp.code },
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  assert.equal(verified.json.referralReward, undefined);
  assert.equal(verified.json.user.walletBalance, 0);
  const userId = verified.json.user.id;
  fixtureIds.users.push(new mongoose.Types.ObjectId(userId));

  // Signup records the referral but does not credit or consume the offer.
  const signedUp = await User.findById(userId).lean();
  assert.equal(String(signedUp.referralOffer), String(referral._id));
  assert.equal(signedUp.referralCode, code);
  const wallet = await request("/user/wallet", { token: verified.json.token });
  assert.equal(wallet.status, 200);
  assert.equal(wallet.json.data.balance, 0);
  assert.equal(wallet.json.data.transactions.length, 0);
  const stored = await Offer.findById(referral._id).lean();
  assert.equal(stored.usedCount, 0);
  assert.equal(stored.code, code);

  // Replaying the consumed OTP cannot create another account or reward.
  const replay = await request("/user/auth/verifyotp", {
    method: "POST",
    body: { email, code: otp.code },
  });
  assert.equal(replay.status, 400);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 0);
  assert.equal(await User.countDocuments({ email }), 1);
  assert.equal(await WalletTransaction.countDocuments({ reason: "referral_reward", user: userId }), 0);

  // An unpaid COD order leaves the referral pending and untouched.
  await placeOrder(userId, verified.json.token, { paid: false });
  assert.equal((await User.findById(userId).lean()).walletBalance, 0);
  assert.equal(await WalletTransaction.countDocuments({ reason: "referral_reward", user: userId }), 0);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 0);
  assert.equal(
    String((await User.findById(userId).lean()).referralOffer),
    String(referral._id),
  );

  // The first paid order credits the reward once and consumes the offer.
  await placeOrder(userId, verified.json.token, { paid: true });
  const paidUser = await User.findById(userId).lean();
  assert.equal(paidUser.walletBalance, 300);
  assert.equal(paidUser.referralOffer, null);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);
  const walletAfter = await request("/user/wallet", { token: verified.json.token });
  assert.equal(walletAfter.status, 200);
  assert.equal(walletAfter.json.data.balance, 300);
  assert.equal(walletAfter.json.data.transactions.length, 1);
  assert.equal(walletAfter.json.data.transactions[0].reason, "referral_reward");
  assert.equal(walletAfter.json.data.transactions[0].amount, 300);

  // A second paid order does not credit the reward again.
  await placeOrder(userId, verified.json.token, { paid: true });
  assert.equal((await User.findById(userId).lean()).walletBalance, 300);
  assert.equal(await WalletTransaction.countDocuments({ reason: "referral_reward", user: userId }), 1);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);

  // A non-string referral payload is rejected before reaching the database.
  const badReferral = await request("/user/auth/register", {
    method: "POST",
    body: {
      name: "Bad Referral",
      email: `bad-ref-${suffix}@samverse.test`,
      phone: "9876543219",
      password,
      confirmPassword: password,
      referral: { $ne: "" },
    },
  });
  assert.equal(badReferral.status, 400);
  assert.ok(badReferral.json.errors?.referral);

  // An unknown referral code never blocks the signup or records a referral.
  const plainEmail = `plain-${suffix}@samverse.test`;
  const plain = await request("/user/auth/register", {
    method: "POST",
    body: {
      name: "Plain Friend",
      email: plainEmail,
      phone: "9876543211",
      password,
      confirmPassword: password,
      referral: "NOT-A-REAL-CODE",
    },
  });
  assert.equal(plain.status, 201);
  const plainOtp = codes.find((entry) => entry.to === plainEmail);
  const plainVerified = await request("/user/auth/verifyotp", {
    method: "POST",
    body: { email: plainEmail, code: plainOtp.code },
  });
  assert.equal(plainVerified.status, 200);
  assert.equal(plainVerified.json.referralReward, undefined);
  fixtureIds.users.push(new mongoose.Types.ObjectId(plainVerified.json.user.id));
  const plainUser = await User.findById(plainVerified.json.user.id).lean();
  assert.equal(plainUser.referralOffer, null);
  assert.equal(plainUser.referralCode, "");
  assert.equal(
    await WalletTransaction.countDocuments({ reason: "referral_reward", user: plainVerified.json.user.id }),
    0,
  );

  // A used referral cannot be hard-deleted; disabling is the supported path.
  const blockedDelete = await request(`/admin/offers/${referral._id}`, {
    method: "DELETE",
    token: adminToken,
  });
  assert.equal(blockedDelete.status, 409);
  assert.ok(await Offer.findById(referral._id));

  // Inactive referral stops resolving and stops rewarding.
  await request(`/admin/offers/${referral._id}/toggle`, {
    method: "PATCH",
    token: adminToken,
  });
  const inactive = await request(`/user/auth/referral/${referral.token}`);
  assert.equal(inactive.status, 404);
});

test("cancelling the qualifying order claws back the referral reward once", async () => {
  const code = `CLW-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "Clawback reward",
    value: 300,
    code,
  });
  const { user, token } = await makeUser();
  await User.updateOne(
    { _id: user._id },
    { $set: { referralOffer: referral._id, referralCode: code } },
  );

  const first = await placeOrder(user._id, token, { paid: true });
  const reward = await WalletTransaction.findOne({
    user: user._id,
    reason: "referral_reward",
  }).lean();
  assert.equal(reward.orderRef, first.orderRef);
  assert.equal((await User.findById(user._id).lean()).walletBalance, 300);

  const cancelled = await request(`/user/orders/${first.orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "Ordered by mistake" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.status, "cancelled");
  assert.equal(cancelled.json.data.paymentStatus, "refunded");
  assert.equal(cancelled.json.data.refundedAmount, 500);

  // Reward 300 + refund 500 - clawback 300 leaves the refunded total.
  const wallet = await request("/user/wallet", { token });
  assert.equal(wallet.status, 200);
  assert.equal(wallet.json.data.balance, 500);
  const clawback = wallet.json.data.transactions.find(
    (entry) => entry.reason === "referral_clawback",
  );
  assert.ok(clawback);
  assert.equal(clawback.type, "debit");
  assert.equal(clawback.amount, 300);
  assert.equal(clawback.balanceAfter, 500);
  assert.equal(clawback.orderRef, first.orderRef);

  const retry = await request(`/user/orders/${first.orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "Second try" },
  });
  assert.equal(retry.status, 409);
  assert.equal(
    await WalletTransaction.countDocuments({ user: user._id, reason: "referral_clawback" }),
    1,
  );
  const unchanged = await request("/user/wallet", { token });
  assert.equal(unchanged.json.data.balance, 500);

  // A later paid order never re-rewards after the clawback.
  await placeOrder(user._id, token, { paid: true });
  assert.equal((await User.findById(user._id).lean()).walletBalance, 500);
  assert.equal(
    await WalletTransaction.countDocuments({ user: user._id, reason: "referral_reward" }),
    1,
  );
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);
});

test("spending the referral reward before cancelling the qualifying order leaves a negative balance", async () => {
  const code = `NEG-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "Spendable reward",
    value: 300,
    code,
  });
  const { user, token, address } = await makeUser();
  await User.updateOne(
    { _id: user._id },
    { $set: { referralOffer: referral._id, referralCode: code } },
  );

  // Qualifying order is smaller than the reward so the clawback exceeds the refund.
  const qualifying = await placeOrder(user._id, token, { paid: true, price: 200 });
  assert.equal((await User.findById(user._id).lean()).walletBalance, 300);

  const category = await makeCategory();
  const spendProduct = await makeProduct(category, { price: 300, stock: 5 });
  await addToCart(token, spendProduct._id);
  const spent = await request("/user/payments/wallet/pay", {
    method: "POST",
    token,
    body: { addressId: String(address._id), codes: [] },
  });
  assert.equal(spent.status, 200, JSON.stringify(spent.json));
  assert.equal(spent.json.data.total, 300);
  assert.equal(spent.json.data.walletBalance, 0);

  const cancelled = await request(`/user/orders/${qualifying.orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "Changed my mind" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.paymentStatus, "refunded");

  // Refund 200 - clawback 300 = -100; the ledger row records the negative balance.
  const negative = await request("/user/wallet", { token });
  assert.equal(negative.status, 200);
  assert.equal(negative.json.data.balance, -100);
  const clawback = negative.json.data.transactions.find(
    (entry) => entry.reason === "referral_clawback",
  );
  assert.equal(clawback.amount, 300);
  assert.equal(clawback.balanceAfter, -100);
  assert.equal(clawback.orderRef, qualifying.orderRef);

  // Refunding the wallet-paid spend order offsets the debt.
  const offset = await request(`/user/orders/${spent.json.data.orderRef}/cancel`, {
    method: "POST",
    token,
    body: { reason: "No longer needed" },
  });
  assert.equal(offset.status, 200, JSON.stringify(offset.json));
  assert.equal(offset.json.data.paymentStatus, "refunded");
  const settled = await request("/user/wallet", { token });
  assert.equal(settled.json.data.balance, 200);
  assert.equal(
    await WalletTransaction.countDocuments({ user: user._id, reason: "referral_clawback" }),
    1,
  );
});

test("referral maxUses stops rewarding once the cap is reached", async (t) => {
  const codes = [];
  t.mock.method(mailer, "sendOtpMail", async (to, code) => {
    codes.push({ to, code });
  });
  const code = `CAP-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "One-time invite",
    value: 150,
    code,
    maxUses: 1,
  });
  assert.equal(referral.maxUses, 1);

  const password = "ReferralPass1";
  const signUp = async (n) => {
    const email = `cap-${n}-${suffix}@samverse.test`;
    const registered = await request("/user/auth/register", {
      method: "POST",
      body: {
        name: n === 1 ? "Capped Friend One" : "Capped Friend Two",
        email,
        phone: `98765432${String(20 + n).padStart(2, "0")}`,
        password,
        confirmPassword: password,
        referral: code,
      },
    });
    assert.equal(registered.status, 201, JSON.stringify(registered.json));
    const otp = codes.find((entry) => entry.to === email);
    const verified = await request("/user/auth/verifyotp", {
      method: "POST",
      body: { email, code: otp.code },
    });
    assert.equal(verified.status, 200, JSON.stringify(verified.json));
    fixtureIds.users.push(new mongoose.Types.ObjectId(verified.json.user.id));
    return verified.json;
  };

  const first = await signUp(1);
  const second = await signUp(2);
  assert.equal(first.referralReward, undefined);
  assert.equal(second.referralReward, undefined);
  assert.equal(first.user.walletBalance, 0);
  assert.equal(second.user.walletBalance, 0);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 0);

  // Both signups recorded the live referral; the cap is only claimed by the
  // first user's paid order.
  await placeOrder(first.user.id, first.token, { paid: true });
  assert.equal((await User.findById(first.user.id).lean()).walletBalance, 150);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);

  await placeOrder(second.user.id, second.token, { paid: true });
  const secondUser = await User.findById(second.user.id).lean();
  assert.equal(secondUser.walletBalance, 0);
  assert.equal(secondUser.referralOffer, null);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);
  assert.equal(
    await WalletTransaction.countDocuments({ reason: "referral_reward", user: second.user.id }),
    0,
  );

  // A signup after the cap is already consumed records no referral at all.
  const third = await signUp(3);
  const thirdUser = await User.findById(third.user.id).lean();
  assert.equal(thirdUser.referralOffer, null);
  assert.equal(thirdUser.referralCode, "");
  await placeOrder(third.user.id, third.token, { paid: true });
  assert.equal((await User.findById(third.user.id).lean()).walletBalance, 0);
  assert.equal(
    await WalletTransaction.countDocuments({ reason: "referral_reward", user: third.user.id }),
    0,
  );
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);
});

test("referral reward is skipped when the user was already credited at signup", async () => {
  const code = `OLD-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "Legacy reward",
    value: 100,
    code,
  });
  const { user, token } = await makeUser();
  await User.updateOne(
    { _id: user._id },
    { $set: { referralOffer: referral._id, referralCode: code, walletBalance: 100 } },
  );
  await WalletTransaction.create({
    user: user._id,
    type: "credit",
    amount: 100,
    balanceAfter: 100,
    reason: "referral_reward",
    note: "Legacy reward",
    key: `referral:${user._id}`,
  });

  // The pre-existing ledger row must not be doubled or throw on duplicate key.
  await placeOrder(user._id, token, { paid: true });
  const legacy = await User.findById(user._id).lean();
  assert.equal(legacy.referralOffer, null);
  assert.equal(legacy.walletBalance, 100);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 0);
  assert.equal(
    await WalletTransaction.countDocuments({ reason: "referral_reward", user: user._id }),
    1,
  );
});

test("a fully coupon-covered wallet order does not trigger the referral reward", async () => {
  const code = `ZERO-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "Zero-total reward",
    value: 200,
    code,
  });
  const { user, token, address } = await makeUser();
  await User.updateOne(
    { _id: user._id },
    { $set: { referralOffer: referral._id, referralCode: code } },
  );
  const category = await makeCategory();
  const product = await makeProduct(category, { price: 500, stock: 5 });
  const coupon = await Coupon.create({
    code: `FREE${suffix.slice(-8)}`.toUpperCase(),
    description: "Fully covered order",
    type: "percent",
    value: 100,
    minCartValue: 0,
    expiresAt: null,
    maxUses: null,
    maxUsesPerUser: null,
    scope: "all",
    stackGroup: "catalog",
    isActive: true,
  });
  fixtureIds.coupons.push(coupon._id);
  await addToCart(token, product._id);

  const covered = await couponService.checkout(
    user._id,
    { addressId: address._id, codes: [coupon.code] },
    { paymentMethod: "wallet", paymentStatus: "paid", debitWallet: true, paidAt: new Date() },
  );
  assert.equal(covered.total, 0);
  const cancelled = await orderService.cancelItems(user._id, covered.orderRef, {
    itemIndexes: [0],
    reason: "zero total cancel",
  });
  assert.equal(cancelled.paymentStatus, "refunded");
  const pending = await User.findById(user._id).lean();
  assert.equal(pending.walletBalance, 0);
  assert.equal(String(pending.referralOffer), String(referral._id));
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 0);
  assert.equal(
    await WalletTransaction.countDocuments({ reason: "referral_reward", user: user._id }),
    0,
  );

  // A later paid order with a positive total still credits the reward.
  await placeOrder(user._id, token, { paid: true });
  assert.equal((await User.findById(user._id).lean()).walletBalance, 200);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);
});

test("wallet-paid order returns the wallet balance including the referral reward", async () => {
  const code = `WAL-${suffix.slice(0, 8).toUpperCase()}`;
  const referral = await createOffer({
    scope: "referral",
    title: "Wallet reward",
    value: 300,
    code,
  });
  const { user, token, address } = await makeUser();
  await User.updateOne(
    { _id: user._id },
    { $set: { referralOffer: referral._id, referralCode: code, walletBalance: 600 } },
  );
  const category = await makeCategory();
  const product = await makeProduct(category, { price: 500, stock: 5 });
  await addToCart(token, product._id);

  const result = await couponService.checkout(
    user._id,
    { addressId: address._id, codes: [] },
    { paymentMethod: "wallet", paymentStatus: "paid", debitWallet: true, paidAt: new Date() },
  );
  assert.equal(result.total, 500);
  assert.equal(result.walletBalance, 400);
  const stored = await User.findById(user._id).lean();
  assert.equal(stored.walletBalance, 400);
  assert.equal(stored.referralOffer, null);
  assert.equal((await Offer.findById(referral._id).lean()).usedCount, 1);
  assert.equal(await WalletTransaction.countDocuments({ user: user._id }), 2);
  assert.equal(
    await WalletTransaction.countDocuments({ reason: "referral_reward", user: user._id }),
    1,
  );
});

test("referral reward claims the offer stored at signup, not the code's current owner", async () => {
  const codeA = `IDA-${suffix.slice(0, 8).toUpperCase()}`;
  const codeB = `IDB-${suffix.slice(0, 8).toUpperCase()}`;
  const offerA = await createOffer({
    scope: "referral",
    title: "Stored offer",
    value: 120,
    code: codeA,
  });
  const offerB = await createOffer({
    scope: "referral",
    title: "Reused code offer",
    value: 999,
    code: codeB,
  });
  const { user, token } = await makeUser();
  await User.updateOne(
    { _id: user._id },
    { $set: { referralOffer: offerA._id, referralCode: codeB } },
  );

  await placeOrder(user._id, token, { paid: true });
  const rewarded = await User.findById(user._id).lean();
  assert.equal(rewarded.walletBalance, 120);
  assert.equal(rewarded.referralOffer, null);
  assert.equal((await Offer.findById(offerA._id).lean()).usedCount, 1);
  assert.equal((await Offer.findById(offerB._id).lean()).usedCount, 0);
});

test("partial PATCH merges stored values and ignores protected fields", async () => {
  const category = await makeCategory();
  const product = await makeProduct(category, { price: 1000, mrp: 1000 });
  const offer = await createOffer({
    scope: "product",
    title: "Window offer",
    product: String(product._id),
    type: "flat",
    value: 100,
    startsAt: "2026-01-01",
    endsAt: "2099-01-01",
  });

  // Changing only the value keeps the stored window and type.
  const partial = await request(`/admin/offers/${offer._id}`, {
    method: "PATCH",
    token: adminToken,
    body: { value: 200 },
  });
  assert.equal(partial.status, 200, JSON.stringify(partial.json));
  assert.equal(partial.json.data.value, 200);
  assert.equal(partial.json.data.type, "flat");
  assert.ok(partial.json.data.startsAt);
  assert.ok(partial.json.data.endsAt);

  // Merged validation catches a percent type against the stored flat value.
  const tooBig = await request(`/admin/offers/${offer._id}`, {
    method: "PATCH",
    token: adminToken,
    body: { type: "percent" },
  });
  assert.equal(tooBig.status, 400);
  assert.equal((await Offer.findById(offer._id).lean()).type, "flat");

  // The merged end date cannot precede the stored start date.
  const badEnd = await request(`/admin/offers/${offer._id}`, {
    method: "PATCH",
    token: adminToken,
    body: { endsAt: "2025-12-31" },
  });
  assert.equal(badEnd.status, 400);
  assert.equal((await Offer.findById(offer._id).lean()).endsAt.toISOString().slice(0, 10), "2099-01-01");

  // Scope, usage counters, tokens and creators cannot be edited through PATCH.
  const protectedPatch = await request(`/admin/offers/${offer._id}`, {
    method: "PATCH",
    token: adminToken,
    body: {
      title: "Renamed",
      scope: "referral",
      usedCount: 99,
      token: "injected-token",
      createdBy: "0123456789abcdef01234567",
      category: String(category._id),
    },
  });
  assert.equal(protectedPatch.status, 200, JSON.stringify(protectedPatch.json));
  const stored = await Offer.findById(offer._id).lean();
  assert.equal(stored.scope, "product");
  assert.equal(stored.title, "Renamed");
  assert.equal(stored.usedCount, 0);
  assert.equal(stored.token, undefined);
  assert.equal(String(stored.product), String(product._id));
  assert.equal(stored.category, null);
});

test("catalog list and detail round 105 at 10% identically", async () => {
  const category = await makeCategory();
  const product = await makeProduct(category, { price: 105, mrp: 200 });
  await createOffer({
    scope: "product",
    title: "Ten percent",
    product: String(product._id),
    type: "percent",
    value: 10,
  });

  // 10% of 105 is 10.5 -> rounds half up to 11 -> 94 everywhere.
  const detail = await detailOf(product);
  assert.equal(detail.price, 94);

  const listed = await request(`/products?category=${category.slug}`);
  assert.equal(listed.status, 200);
  const row = listed.json.products.find((item) => item._id === String(product._id));
  assert.equal(row.price, 94);

  const inside = await request(`/products?category=${category.slug}&maxPrice=94`);
  assert.equal(inside.status, 200);
  assert.ok(inside.json.products.some((item) => item._id === String(product._id)));

  const outside = await request(`/products?category=${category.slug}&minPrice=95`);
  assert.equal(outside.status, 200);
  assert.ok(outside.json.products.every((item) => item._id !== String(product._id)));

  assert.equal(pricing.bestOffer(0, [{ type: "percent", value: 50 }]).price, 0);
});

test("admin offer list tolerates a product that was later removed", async () => {
  const category = await makeCategory();
  const product = await makeProduct(category);
  const offer = await createOffer({
    scope: "product",
    title: "Orphaned offer",
    product: String(product._id),
    type: "percent",
    value: 15,
  });
  await Product.deleteOne({ _id: product._id });
  fixtureIds.products = fixtureIds.products.filter((id) => String(id) !== String(product._id));

  const listed = await request("/admin/offers", { token: adminToken });
  assert.equal(listed.status, 200);
  const row = listed.json.data.find((item) => item._id === offer._id);
  assert.ok(row);
  assert.equal(row.product, null);
});
