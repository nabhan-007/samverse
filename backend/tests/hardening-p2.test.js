const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");
const sharp = require("sharp");

const app = require("../src/app");
const User = require("../src/models/userModel");
const Review = require("../src/models/reviewModel");
const CouponUse = require("../src/models/couponUseModel");
const Order = require("../src/models/orderModel");
const Coupon = require("../src/models/couponModel");
const Category = require("../src/models/categoryModel");
const Product = require("../src/models/productModel");
const RefreshToken = require("../src/models/refreshTokenModel");
const WalletTransaction = require("../src/models/walletTransactionModel");
const PaymentAttempt = require("../src/models/paymentAttemptModel");
const OauthCode = require("../src/models/oauthCodeModel");
const Otp = require("../src/models/otpModel");
const adminService = require("../src/services/adminService");
const couponService = require("../src/services/couponService");
const reviewService = require("../src/services/reviewService");
const tokenService = require("../src/services/tokenService");
const imageStore = require("../src/utils/imageStore");
const messages = require("../src/constants/messages");
const { parseTrustProxy } = require("../src/utils/trustProxy");
const { parseExpiresAt, validateCoupon } = require("../src/validators/couponValidator");
const { signToken } = require("../src/utils/token");
const authValidator = require("../src/validators/authValidator");
const userValidator = require("../src/validators/userValidator");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const userIds = [];
const couponIds = [];
const productIds = [];
const categoryIds = [];
let sequence = 0;
let server;
let baseUrl;

const makeUser = async (label) => {
  const user = await User.create({
    name: "P2 Hardening User",
    email: `p2-${label}-${suffix}-${++sequence}@samverse.test`,
    phone: null,
    passwordHash: "x",
    emailVerified: true,
  });
  userIds.push(user._id);
  return user;
};

const request = async (pathname, { method = "GET", token, cookie, body } = {}) => {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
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
  if (mongoose.connection.readyState !== 0) {
    await Promise.allSettled([
      Review.deleteMany({ user: { $in: userIds } }),
      CouponUse.deleteMany({ user: { $in: userIds } }),
      Order.deleteMany({ user: { $in: userIds } }),
      RefreshToken.deleteMany({ user: { $in: userIds } }),
      WalletTransaction.deleteMany({ user: { $in: userIds } }),
      PaymentAttempt.deleteMany({ user: { $in: userIds } }),
      OauthCode.deleteMany({ user: { $in: userIds } }),
      Otp.deleteMany({ email: new RegExp(suffix) }),
      User.deleteMany({ _id: { $in: userIds } }),
      Coupon.deleteMany({ _id: { $in: couponIds } }),
      Product.deleteMany({ _id: { $in: productIds } }),
      Category.deleteMany({ _id: { $in: categoryIds } }),
    ]);
    await mongoose.disconnect();
  }
});

test("trust proxy defaults off and only accepts explicit hop counts", () => {
  assert.deepEqual(parseTrustProxy(undefined), { hops: false, invalid: "" });
  assert.deepEqual(parseTrustProxy(null), { hops: false, invalid: "" });
  assert.deepEqual(parseTrustProxy(""), { hops: false, invalid: "" });
  assert.deepEqual(parseTrustProxy("  "), { hops: false, invalid: "" });
  assert.deepEqual(parseTrustProxy("0"), { hops: false, invalid: "" });
  assert.deepEqual(parseTrustProxy("1"), { hops: 1, invalid: "" });
  assert.deepEqual(parseTrustProxy(" 2 "), { hops: 2, invalid: "" });
  for (const bad of ["false", "true", "TRUE", "abc", "-1", "0.5", "1.0", "1e2", "01"]) {
    assert.deepEqual(parseTrustProxy(bad), { hops: false, invalid: bad.trim() }, bad);
  }
  // test.env has no TRUST_PROXY, so the app must not trust X-Forwarded-For.
  assert.equal(app.get("trust proxy"), false);
});

test("malformed cookie percent escape is treated as missing, not a 500", async () => {
  const refresh = await request("/user/auth/refresh", {
    method: "POST",
    cookie: "refreshToken=%E0",
    body: {},
  });
  assert.equal(refresh.status, 401);
  assert.equal(refresh.json.message, messages.auth.signInAgain);

  const callback = await fetch(
    `${baseUrl}/user/auth/google/callback?code=x&state=y`,
    {
      headers: { Cookie: "oauth_state=%E0" },
      redirect: "manual",
    },
  );
  assert.equal(callback.status, 302);
  const location = callback.headers.get("location") || "";
  assert.ok(location.includes(`error=${encodeURIComponent(messages.oauth.expired)}`));
});

test("uploads must match the declared image magic bytes", async (t) => {
  const user = await makeUser("upload");
  const token = signToken(user);

  const fake = new FormData();
  fake.append(
    "avatar",
    new Blob([Buffer.from("plain text, not a png")], { type: "image/png" }),
    "fake.png",
  );
  const rejected = await fetch(`${baseUrl}/user/profile/avatar`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: fake,
  });
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).message, messages.common.imageType);

  let saved = 0;
  t.mock.method(imageStore, "save", async ({ mimetype }) => {
    saved += 1;
    return { url: `/uploads/products/${suffix}.png`, publicId: `${suffix}.png`, mimetype };
  });
  const png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .png()
    .toBuffer();
  const real = new FormData();
  real.append("avatar", new Blob([png], { type: "image/png" }), "real.png");
  const accepted = await fetch(`${baseUrl}/user/profile/avatar`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: real,
  });
  assert.equal(accepted.status, 200, JSON.stringify(await accepted.json().catch(() => ({}))));
  assert.equal(saved, 1);
});

test("validators reject non-string values with 400 instead of throwing", async () => {
  const register = await request("/user/auth/register", {
    method: "POST",
    body: {
      name: "Valid Name",
      email: "valid@example.com",
      phone: "9876543210",
      password: ["Abcd1234"],
      confirmPassword: ["Abcd1234"],
    },
  });
  assert.equal(register.status, 400);
  assert.ok(register.json.errors.password);

  const login = await request("/user/auth/login", {
    method: "POST",
    body: { email: {}, password: ["Abcd1234"] },
  });
  assert.equal(login.status, 400);
  assert.ok(login.json.errors.email);
  assert.ok(login.json.errors.password);

  const regErrors = authValidator.validateRegister({
    name: [],
    email: ["a@b.co"],
    phone: {},
    password: { length: 8 },
    confirmPassword: "Abcd1234",
  });
  assert.ok(regErrors.name && regErrors.email && regErrors.phone && regErrors.password);
  assert.ok(authValidator.validateLogin({ email: 7, password: [] }).password);
  assert.ok(authValidator.validateVerifyOtp({ email: "a@b.co", code: ["123456"] }).code);
  assert.ok(authValidator.validateEmailOnly({ email: ["a@b.co"] }).email);
  assert.ok(
    authValidator.validateNewPassword({
      email: "a@b.co",
      code: { length: 6 },
      password: ["Abcd1234"],
      confirmPassword: [],
    }).code,
  );

  const address = userValidator.validateAddress({
    name: [],
    address: {},
    city: 7,
    pin: 123456,
    phone: [],
  });
  assert.deepEqual(Object.keys(address).sort(), ["address", "city", "name", "phone", "pin"]);

  const profile = userValidator.validateProfileUpdate({ name: {}, phone: ["9876543210"] });
  assert.ok(profile.name && profile.phone);

  const changed = userValidator.validateChangePassword({
    currentPassword: [],
    password: { length: 8 },
    confirmPassword: [],
  });
  assert.ok(changed.currentPassword && changed.password);

  const emailChange = userValidator.validateEmailChange({
    email: [],
    currentPassword: {},
  });
  assert.ok(emailChange.email && emailChange.currentPassword);

  const base = {
    email: "name-test@samverse.test",
    phone: "9876543210",
    password: "Abcd1234",
    confirmPassword: "Abcd1234",
  };
  assert.equal(
    authValidator.validateRegister({ ...base, name: "Nabhan@" }).name,
    messages.validation.nameLettersOnly,
  );
  assert.equal(
    authValidator.validateRegister({ ...base, name: "Nabhan 2" }).name,
    messages.validation.nameNoDigits,
  );
  assert.equal(authValidator.validateRegister({ ...base, name: "Nabhan Ali" }).name, undefined);
  assert.equal(authValidator.validateRegister({ ...base, name: "José" }).name, undefined);
  assert.equal(
    userValidator.validateProfileUpdate({ name: "Nabhan!", phone: "9876543210" }).name,
    messages.validation.nameLettersOnly,
  );
  const addressInput = {
    name: "Nabhan@",
    address: "12 Beach Road",
    city: "Kozhikode",
    pin: "673001",
    phone: "9876543210",
  };
  assert.equal(
    userValidator.validateAddress(addressInput).name,
    messages.validation.nameLettersOnly,
  );

  const emailCode = userValidator.validateEmailChangeCode({
    email: "a@b.co",
    code: [123456],
    currentPassword: null,
  });
  assert.ok(emailCode.code && emailCode.currentPassword);
});

test("blocking a user revokes refresh tokens so unblock cannot revive them", async () => {
  const user = await makeUser("block");
  const { refreshToken } = await tokenService.issue(user);

  await adminService.setBlocked(user._id, true);
  let response = await request("/user/auth/refresh", {
    method: "POST",
    cookie: `refreshToken=${refreshToken}`,
    body: {},
  });
  assert.equal(response.status, 401);
  assert.equal(await RefreshToken.countDocuments({ user: user._id }), 0);

  await adminService.setBlocked(user._id, false);
  response = await request("/user/auth/refresh", {
    method: "POST",
    cookie: `refreshToken=${refreshToken}`,
    body: {},
  });
  assert.equal(response.status, 401);
});

test("deleteUser cleans reviews, coupon uses and review photos", async (t) => {
  const user = await makeUser("delete");
  const removed = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });
  const photoId = `review-photo-${suffix}-1`;
  await Review.create({
    product: new mongoose.Types.ObjectId(),
    user: user._id,
    rating: 4,
    body: "Disposable review for delete cleanup.",
    images: [{ url: "https://example.com/review.jpg", publicId: photoId }],
  });
  await CouponUse.create({
    coupon: new mongoose.Types.ObjectId(),
    user: user._id,
    orderRef: `SV-DEL-${suffix}`,
  });

  const result = await adminService.deleteUser(user._id);
  assert.equal(String(result.id), String(user._id));
  assert.equal(await User.findById(user._id), null);
  assert.equal(await Review.countDocuments({ user: user._id }), 0);
  assert.equal(await CouponUse.countDocuments({ user: user._id }), 0);
  assert.ok(removed.includes(photoId));
});

test("deleteUser cascades ratings, coupon counts, wallet, OTP, OAuth and payment rows", async () => {
  const user = await makeUser("cascade");
  const other = await makeUser("cascade-other");
  const hash = (label) => crypto.createHash("sha256").update(`${label}-${suffix}`).digest("hex");
  const expiresAt = new Date(Date.now() + 60_000);

  const category = await Category.create({
    name: `Delete Cascade Category ${suffix}`,
    slug: `delete-cascade-${suffix}`,
  });
  categoryIds.push(category._id);
  const baseProduct = {
    description: "Disposable product for delete cascade tests.",
    brand: "Samverse Test",
    category: category._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/delete-cascade/${suffix}-${index}.jpg`,
      publicId: `delete-cascade-${suffix}-${index}`,
    })),
    mrp: 500,
    price: 450,
    stock: 10,
  };
  const product = await Product.create({
    ...baseProduct,
    name: `Delete Cascade Product ${suffix}`,
    slug: `delete-cascade-${suffix}`,
    rating: { average: 3, count: 2 },
  });
  const soloProduct = await Product.create({
    ...baseProduct,
    name: `Delete Solo Product ${suffix}`,
    slug: `delete-cascade-solo-${suffix}`,
    rating: { average: 5, count: 1 },
  });
  productIds.push(product._id, soloProduct._id);

  await Review.create([
    { product: product._id, user: user._id, rating: 2, body: "Deleted user's review." },
    { product: product._id, user: other._id, rating: 4, body: "Surviving user's review." },
    { product: soloProduct._id, user: user._id, rating: 5, body: "Solo deleted review." },
  ]);
  await Review.updateOne(
    { product: product._id, user: other._id },
    { $set: { helpfulBy: [user._id] } },
  );

  await WalletTransaction.create([
    {
      user: user._id,
      type: "credit",
      amount: 100,
      balanceAfter: 100,
      reason: "referral_reward",
      key: `del-wallet-1-${suffix}`,
    },
    {
      user: user._id,
      type: "debit",
      amount: 40,
      balanceAfter: 60,
      reason: "order_payment",
      orderRef: `SV-DEL-W-${suffix}`,
      key: `del-wallet-2-${suffix}`,
    },
    {
      user: other._id,
      type: "credit",
      amount: 50,
      balanceAfter: 50,
      reason: "referral_reward",
      key: `del-wallet-other-${suffix}`,
    },
  ]);

  const coupon = await Coupon.create({
    code: `DEL${suffix}`.toUpperCase(),
    type: "flat",
    value: 50,
    usedCount: 3,
  });
  const driftedCoupon = await Coupon.create({
    code: `DRF${suffix}`.toUpperCase(),
    type: "flat",
    value: 20,
    usedCount: 0,
  });
  couponIds.push(coupon._id, driftedCoupon._id);
  await CouponUse.create([
    { coupon: coupon._id, user: user._id, orderRef: `SV-DEL-C1-${suffix}` },
    { coupon: coupon._id, user: user._id, orderRef: `SV-DEL-C2-${suffix}` },
    { coupon: coupon._id, user: other._id, orderRef: `SV-DEL-C3-${suffix}` },
    { coupon: driftedCoupon._id, user: user._id, orderRef: `SV-DEL-C4-${suffix}` },
  ]);

  const pendingEmail = `pending-${suffix}@samverse.test`;
  await Otp.create([
    { email: user.email, purpose: "reset", codeHash: hash("otp-user"), expiresAt },
    {
      email: pendingEmail,
      purpose: "email-change",
      codeHash: hash("otp-pending"),
      payload: { userId: String(user._id) },
      expiresAt,
    },
    { email: other.email, purpose: "reset", codeHash: hash("otp-other"), expiresAt },
  ]);

  await OauthCode.create([
    { codeHash: hash("oauth-user"), user: user._id, expiresAt },
    { codeHash: hash("oauth-other"), user: other._id, expiresAt },
  ]);

  await PaymentAttempt.create([
    {
      attemptRef: `del-attempt-1-${suffix}`,
      user: user._id,
      mode: "test",
      razorpayOrderId: `order_1_${suffix}`,
      amount: 100,
      addressId: new mongoose.Types.ObjectId(),
      orderRef: `SV-DEL-P1-${suffix}`,
      status: "failed",
      expiresAt,
    },
    {
      attemptRef: `del-attempt-sim-${suffix}`,
      user: user._id,
      mode: "simulator",
      razorpayOrderId: `order_sim_${suffix}`,
      amount: 100,
      addressId: new mongoose.Types.ObjectId(),
      orderRef: `SV-DEL-PSIM-${suffix}`,
      expiresAt,
    },
    {
      attemptRef: `del-attempt-2-${suffix}`,
      user: other._id,
      mode: "test",
      razorpayOrderId: `order_2_${suffix}`,
      amount: 100,
      addressId: new mongoose.Types.ObjectId(),
      orderRef: `SV-DEL-P2-${suffix}`,
      status: "failed",
      expiresAt,
    },
  ]);

  const result = await adminService.deleteUser(user._id);
  assert.equal(String(result.id), String(user._id));
  assert.equal(await User.findById(user._id), null);
  assert.ok(await User.findById(other._id));

  assert.equal(await Review.countDocuments({ user: user._id }), 0);
  const survivingReview = await Review.findOne({ product: product._id, user: other._id });
  assert.equal(survivingReview.helpfulBy.length, 0);
  const updatedProduct = await Product.findById(product._id);
  assert.equal(updatedProduct.rating.average, 4);
  assert.equal(updatedProduct.rating.count, 1);
  const updatedSolo = await Product.findById(soloProduct._id);
  assert.equal(updatedSolo.rating.average, 0);
  assert.equal(updatedSolo.rating.count, 0);

  assert.equal(await WalletTransaction.countDocuments({ user: user._id }), 0);
  assert.equal(await WalletTransaction.countDocuments({ user: other._id }), 1);

  assert.equal(await CouponUse.countDocuments({ user: user._id }), 0);
  assert.equal(await CouponUse.countDocuments({ coupon: coupon._id, user: other._id }), 1);
  assert.equal((await Coupon.findById(coupon._id)).usedCount, 1);
  assert.equal((await Coupon.findById(driftedCoupon._id)).usedCount, 0);

  assert.equal(await Otp.countDocuments({ email: user.email }), 0);
  assert.equal(await Otp.countDocuments({ email: pendingEmail }), 0);
  assert.equal(await Otp.countDocuments({ email: other.email }), 1);
  assert.equal(await OauthCode.countDocuments({ user: user._id }), 0);
  assert.equal(await OauthCode.countDocuments({ user: other._id }), 1);
  assert.equal(await PaymentAttempt.countDocuments({ user: user._id }), 0);
  assert.equal(await PaymentAttempt.countDocuments({ user: other._id }), 1);
});

test("deleteUser refuses users with unsettled payment attempts", async () => {
  const cases = [
    { label: "paid-unplaced", status: "paid_unplaced", mode: "test" },
    { label: "paid", status: "paid", mode: "test" },
    { label: "processing", status: "processing", mode: "simulator" },
    { label: "created-test", status: "created", mode: "test" },
    { label: "created-live", status: "created", mode: "live" },
  ];

  for (const [index, item] of cases.entries()) {
    const user = await makeUser(`pay-${item.label}`);
    const attempt = await PaymentAttempt.create({
      attemptRef: `del-block-${index}-${suffix}`,
      user: user._id,
      mode: item.mode,
      razorpayOrderId: `order_block_${index}_${suffix}`,
      amount: 100,
      addressId: new mongoose.Types.ObjectId(),
      orderRef: `SV-DEL-B${index}-${suffix}`,
      status: item.status,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await assert.rejects(
      adminService.deleteUser(user._id),
      (err) => err.status === 409 && err.message === messages.admin.userHasPendingPayments,
    );
    assert.ok(await User.findById(user._id));
    assert.ok(await PaymentAttempt.findById(attempt._id));
  }
});

test("listForProduct tolerates a review whose account was deleted", async () => {
  const user = await makeUser("orphan");
  const productId = new mongoose.Types.ObjectId();
  await Review.create({
    product: productId,
    user: user._id,
    rating: 5,
    body: "Orphan review left behind by a direct delete.",
    status: "approved",
  });
  await User.deleteOne({ _id: user._id });
  try {
    const result = await reviewService.listForProduct(String(productId));
    assert.equal(result.reviews.length, 1);
    assert.equal(result.reviews[0].user, null);
    assert.equal(result.reviews[0].userName, messages.review.guestName);
    assert.equal(result.reviews[0].verifiedBuyer, false);
    assert.equal(result.distribution[5], 1);
  } finally {
    await Review.deleteMany({ product: productId });
  }
});

test("deleteUser still refuses a user who owns orders", async () => {
  const user = await makeUser("orders");
  await Order.create({
    orderRef: `SV-DEL-ORD-${suffix}`,
    user: user._id,
    items: [],
    subtotal: 100,
    totalDiscount: 0,
    total: 100,
  });

  await assert.rejects(
    adminService.deleteUser(user._id),
    (err) => err.status === 409 && err.message === messages.admin.userHasOrders,
  );
  assert.ok(await User.findById(user._id));
});

test("coupon validation rejects non-numeric minimum cart and discount cap", () => {
  const errors = validateCoupon({
    code: "BADNUM",
    type: "flat",
    value: 100,
    minCartValue: "abc",
    maxDiscount: "abc",
  });
  assert.equal(errors.minCartValue, messages.validation.minCartNegative);
  assert.equal(errors.maxDiscount, messages.validation.maxDiscountNegative);
});

test("date-only coupon expiry is end of storefront day, datetimes stay as-is", async () => {
  const previousTz = process.env.REPORT_TZ;
  delete process.env.REPORT_TZ;
  try {
    // 2026-12-31 23:59:59.999 in Asia/Kolkata (UTC+5:30), independent of host TZ.
    const endOfDay = parseExpiresAt("2026-12-31");
    assert.equal(endOfDay.toISOString(), "2026-12-31T18:29:59.999Z");

    const iso = "2026-12-31T10:30:00.000Z";
    assert.equal(parseExpiresAt(iso).getTime(), new Date(iso).getTime());

    const admin = await makeUser("couponadmin");
    const body = {
      code: `TZ${suffix.toUpperCase()}`,
      type: "flat",
      value: 100,
      expiresAt: "2026-12-31",
    };
    assert.deepEqual(validateCoupon(body), {});
    const created = await couponService.create(body, admin._id);
    couponIds.push(created._id);

    const stored = await Coupon.findById(created._id);
    assert.equal(stored.expiresAt.toISOString(), "2026-12-31T18:29:59.999Z");
  } finally {
    if (previousTz === undefined) delete process.env.REPORT_TZ;
    else process.env.REPORT_TZ = previousTz;
  }
});
