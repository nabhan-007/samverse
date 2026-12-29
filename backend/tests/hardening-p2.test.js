const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const User = require("../src/models/userModel");
const Review = require("../src/models/reviewModel");
const CouponUse = require("../src/models/couponUseModel");
const Order = require("../src/models/orderModel");
const Coupon = require("../src/models/couponModel");
const RefreshToken = require("../src/models/refreshTokenModel");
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
      User.deleteMany({ _id: { $in: userIds } }),
      Coupon.deleteMany({ _id: { $in: couponIds } }),
    ]);
    await mongoose.disconnect();
  }
});

test("trust proxy defaults off and only accepts explicit hops or true", () => {
  assert.equal(parseTrustProxy(undefined), false);
  assert.equal(parseTrustProxy(null), false);
  assert.equal(parseTrustProxy(""), false);
  assert.equal(parseTrustProxy("0"), false);
  assert.equal(parseTrustProxy("false"), false);
  assert.equal(parseTrustProxy("FALSE"), false);
  assert.equal(parseTrustProxy("abc"), false);
  assert.equal(parseTrustProxy("-1"), false);
  assert.equal(parseTrustProxy("0.5"), false);
  assert.equal(parseTrustProxy("1"), 1);
  assert.equal(parseTrustProxy("2"), 2);
  assert.equal(parseTrustProxy("true"), true);
  assert.equal(parseTrustProxy("TRUE"), true);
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
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from("IHDR-test-body"),
  ]);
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

test("date-only coupon expiry is end of local day, datetimes stay as-is", async () => {
  const local = parseExpiresAt("2026-12-31");
  assert.equal(local.getFullYear(), 2026);
  assert.equal(local.getMonth(), 11);
  assert.equal(local.getDate(), 31);
  assert.equal(local.getHours(), 23);
  assert.equal(local.getMinutes(), 59);
  assert.equal(local.getSeconds(), 59);
  assert.equal(local.getMilliseconds(), 999);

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
  assert.equal(stored.expiresAt.getDate(), 31);
  assert.equal(stored.expiresAt.getHours(), 23);
  assert.equal(stored.expiresAt.getMinutes(), 59);
  assert.equal(stored.expiresAt.getSeconds(), 59);
  assert.equal(stored.expiresAt.getMilliseconds(), 999);
});
