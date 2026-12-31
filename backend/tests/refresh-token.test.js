const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const app = require("../src/app");
const OauthCode = require("../src/models/oauthCodeModel");
const Otp = require("../src/models/otpModel");
const RefreshToken = require("../src/models/refreshTokenModel");
const RevokedToken = require("../src/models/revokedTokenModel");
const User = require("../src/models/userModel");
const { hashToken } = require("../src/utils/token");

const email = `refresh-${Date.now().toString(36)}@samverse.test`;
const adminEmail = `refresh-admin-${Date.now().toString(36)}@samverse.test`;
const password = "RefreshTest1";

let server;
let baseUrl;
let userId;
let adminId;

const request = async (pathname, { method = "GET", token, body, cookie } = {}) => {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;

  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return {
    status: response.status,
    json,
    setCookies: response.headers.getSetCookie(),
  };
};

const cookieNamed = (res, name = "refreshToken") => {
  const raw = res.setCookies.find((value) => value.startsWith(`${name}=`));
  return raw ? raw.split(";")[0] : null;
};

const cookieValue = (cookie) => cookie.slice(cookie.indexOf("=") + 1);

const login = async () => {
  const res = await request("/user/auth/login", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.token, "login must return an access token");
  assert.equal(
    res.json.refreshToken,
    undefined,
    "the refresh token must not be in the JSON body",
  );

  const cookie = cookieNamed(res);
  assert.ok(cookie, "login must set the refresh cookie");

  const setCookie = res.setCookies.find((value) =>
    value.startsWith("refreshToken="),
  );
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);

  return { token: res.json.token, cookie };
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([
    User.init(),
    RefreshToken.init(),
    RevokedToken.init(),
    OauthCode.init(),
    Otp.init(),
  ]);

  const user = await User.create({
    name: "Refresh Test",
    email,
    phone: null,
    passwordHash: await bcrypt.hash(password, 10),
    emailVerified: true,
  });
  userId = user._id;

  const admin = await User.create({
    name: "Refresh Admin",
    email: adminEmail,
    phone: null,
    passwordHash: await bcrypt.hash(password, 10),
    emailVerified: true,
    role: "admin",
  });
  adminId = admin._id;

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (mongoose.connection.readyState !== 0) {
    await Promise.all([
      RefreshToken.deleteMany({ user: { $in: [userId, adminId] } }),
      OauthCode.deleteMany({ user: { $in: [userId, adminId] } }),
      User.deleteMany({ _id: { $in: [userId, adminId] } }),
    ]);
  }
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("login hands out a 15 minute access token and an httpOnly refresh cookie", async () => {
  const { token, cookie } = await login();

  const payload = jwt.decode(token);
  assert.equal(payload.exp - payload.iat, 15 * 60);
  assert.ok(payload.jti, "access token must carry a jti");
  assert.equal(payload.tv, 0, "fresh users start at tokenVersion 0");

  const profile = await request("/user/profile", { token });
  assert.equal(profile.status, 200);
  assert.equal(profile.json.data.email, email);

  const stored = await RefreshToken.findOne({ user: userId });
  assert.ok(stored, "the refresh token must be stored");
  assert.notEqual(
    stored.tokenHash,
    cookieValue(cookie),
    "raw token must not be stored",
  );
});

test("remember me off sets a session cookie with a one-day server expiry", async () => {
  const res = await request("/user/auth/login", {
    method: "POST",
    body: { email, password, remember: false },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));

  const setCookie = res.setCookies.find((value) =>
    value.startsWith("refreshToken="),
  );
  assert.ok(setCookie, "login must set the refresh cookie");
  assert.doesNotMatch(setCookie, /Max-Age|Expires/i);

  const row = await RefreshToken.findOne({
    user: userId,
    remember: false,
    revokedAt: null,
  });
  assert.ok(row, "the stored row must record remember: false");
  const hours = (row.expiresAt.getTime() - Date.now()) / 3600000;
  assert.ok(hours > 23 && hours <= 24.01, `one-day expiry, got ${hours}h`);

  const sessionCookie = cookieNamed(res);
  const rotated = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: sessionCookie,
  });
  assert.equal(rotated.status, 200, JSON.stringify(rotated.json));
  const rotatedCookie = rotated.setCookies.find((value) =>
    value.startsWith("refreshToken="),
  );
  assert.doesNotMatch(
    rotatedCookie,
    /Max-Age|Expires/i,
    "rotation must keep the session cookie when remember me is off",
  );
  const nextRow = await RefreshToken.findOne({
    tokenHash: hashToken(cookieValue(cookieNamed(rotated))),
  });
  assert.equal(nextRow.remember, false);
  assert.ok(nextRow.expiresAt.getTime() - Date.now() < 25 * 3600000);

  await RefreshToken.deleteMany({ user: userId });
});

test("remember me on sets a 30 day persistent cookie", async () => {
  const res = await request("/user/auth/login", {
    method: "POST",
    body: { email, password, remember: true },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));

  const setCookie = res.setCookies.find((value) =>
    value.startsWith("refreshToken="),
  );
  assert.match(setCookie, /Max-Age=2592000/);

  await RefreshToken.deleteMany({ user: userId });
});

test("refresh rotates the cookie and the old cookie stops working", async () => {
  const first = await login();

  const rotated = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: first.cookie,
  });
  assert.equal(rotated.status, 200, JSON.stringify(rotated.json));
  assert.ok(rotated.json.token);
  assert.equal(
    rotated.json.refreshToken,
    undefined,
    "refresh must not put the token in the body",
  );

  const next = cookieNamed(rotated);
  assert.ok(next, "refresh must set a new cookie");
  assert.notEqual(cookieValue(next), cookieValue(first.cookie));

  const profile = await request("/user/profile", { token: rotated.json.token });
  assert.equal(profile.status, 200);

  const replay = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: first.cookie,
  });
  assert.equal(replay.status, 401);
});

test("replaying a rotated cookie ends every session for that user", async () => {
  const first = await login();

  const rotated = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: first.cookie,
  });
  assert.equal(rotated.status, 200);
  const survivor = cookieNamed(rotated);

  // The stale copy arrives again: assume it was stolen.
  await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: first.cookie,
  });

  const dead = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: survivor,
  });
  assert.equal(dead.status, 401, "the live token must be revoked too");

  const live = await RefreshToken.countDocuments({
    user: userId,
    revokedAt: null,
  });
  assert.equal(live, 0);
});

test("logout clears the cookie and deletes the stored token", async () => {
  const { cookie } = await login();

  const out = await request("/user/auth/logout", {
    method: "POST",
    cookie,
  });
  assert.equal(out.status, 200);

  const cleared = out.setCookies.find((value) =>
    value.startsWith("refreshToken="),
  );
  assert.ok(cleared, "logout must clear the cookie");
  assert.match(cleared, /refreshToken=;|Expires=Thu, 01 Jan 1970/i);

  const reuse = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie,
  });
  assert.equal(reuse.status, 401);
});

test("logout revokes the presented access token and is idempotent", async () => {
  const session = await login();
  const payload = jwt.decode(session.token);
  try {
    const before = await request("/user/profile", { token: session.token });
    assert.equal(before.status, 200);

    const out = await request("/user/auth/logout", {
      method: "POST",
      token: session.token,
      cookie: session.cookie,
    });
    assert.equal(out.status, 200, JSON.stringify(out.json));

    const after = await request("/user/profile", { token: session.token });
    assert.equal(after.status, 401, "a logged-out Bearer token must be rejected");

    const again = await request("/user/auth/logout", {
      method: "POST",
      token: session.token,
      cookie: session.cookie,
    });
    assert.equal(again.status, 200, "duplicate logout must ignore E11000");

    const row = await RevokedToken.findOne({ jti: payload.jti }).lean();
    assert.ok(row, "revoked jti must be persisted");
    assert.equal(row.expiresAt.getTime(), payload.exp * 1000);
  } finally {
    await RevokedToken.deleteMany({ jti: payload.jti });
  }
});

test("access tokens missing or malformed jti/tv are rejected", async () => {
  const noClaims = jwt.sign(
    { id: userId, role: "user" },
    process.env.JWT_SECRET,
    { expiresIn: "15m" },
  );
  const missingTv = jwt.sign(
    { id: userId, role: "user", jti: crypto.randomUUID() },
    process.env.JWT_SECRET,
    { expiresIn: "15m" },
  );
  const stringTv = jwt.sign(
    { id: userId, role: "user", jti: crypto.randomUUID(), tv: "0" },
    process.env.JWT_SECRET,
    { expiresIn: "15m" },
  );
  const fractionTv = jwt.sign(
    { id: userId, role: "user", jti: crypto.randomUUID(), tv: 0.5 },
    process.env.JWT_SECRET,
    { expiresIn: "15m" },
  );
  const blankJti = jwt.sign(
    { id: userId, role: "user", jti: "  ", tv: 0 },
    process.env.JWT_SECRET,
    { expiresIn: "15m" },
  );
  for (const token of [noClaims, missingTv, stringTv, fractionTv, blankJti]) {
    const res = await request("/user/profile", { token });
    assert.equal(res.status, 401);
  }
});

test("a junk or missing cookie is rejected and cleared", async () => {
  const junk = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: "refreshToken=not-a-real-token",
  });
  assert.equal(junk.status, 401);

  const empty = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
  });
  assert.equal(empty.status, 401);
  const cleared = empty.setCookies.find((value) =>
    value.startsWith("refreshToken="),
  );
  assert.ok(cleared, "a failed refresh must clear the cookie");
});

test("admin sessions use their own cookie and scope", async () => {
  const res = await request("/admin/auth/login", {
    method: "POST",
    body: { email: adminEmail, password },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.token);
  assert.equal(res.json.refreshToken, undefined);

  const adminCookie = cookieNamed(res, "adminRefresh");
  assert.ok(adminCookie, "admin login must set the admin cookie");
  assert.equal(cookieNamed(res), null, "admin login must not set the user cookie");

  // An admin-scope refresh without the admin cookie fails and leaves the
  // shopper session untouched.
  const userSession = await login();
  const wrongScope = await request("/user/auth/refresh", {
    method: "POST",
    body: { scope: "admin" },
    cookie: userSession.cookie,
  });
  assert.equal(wrongScope.status, 401);

  const stillAlive = await request("/user/auth/refresh", {
    method: "POST",
    body: {},
    cookie: userSession.cookie,
  });
  assert.equal(stillAlive.status, 200);

  const adminRotated = await request("/user/auth/refresh", {
    method: "POST",
    body: { scope: "admin" },
    cookie: adminCookie,
  });
  assert.equal(adminRotated.status, 200, JSON.stringify(adminRotated.json));
  assert.ok(cookieNamed(adminRotated, "adminRefresh"));
});

test("a non-admin login on the admin page leaves no session behind", async () => {
  const before = await RefreshToken.countDocuments({ user: userId });

  const res = await request("/admin/auth/login", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(res.status, 403, JSON.stringify(res.json));

  // authService.login stores a refresh row before the role check; the 403
  // path must revoke it instead of leaving a live row for 30 days.
  assert.equal(await RefreshToken.countDocuments({ user: userId }), before);
});

test("an OAuth one-time code is exchanged for a session", async () => {
  const raw = `oauth-${Date.now().toString(36)}`;
  await OauthCode.create({
    codeHash: hashToken(raw),
    user: userId,
    expiresAt: new Date(Date.now() + 60_000),
  });

  const res = await request("/user/auth/oauth/exchange", {
    method: "POST",
    body: { code: raw },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.token);
  assert.equal(res.json.user.email, email);
  assert.equal(res.json.refreshToken, undefined);
  assert.ok(cookieNamed(res), "the exchange must set the refresh cookie");

  const profile = await request("/user/profile", { token: res.json.token });
  assert.equal(profile.status, 200);
});

test("an OAuth code cannot be reused and expired codes are rejected", async () => {
  const raw = `oauth-reuse-${Date.now().toString(36)}`;
  await OauthCode.create({
    codeHash: hashToken(raw),
    user: userId,
    expiresAt: new Date(Date.now() + 60_000),
  });

  const first = await request("/user/auth/oauth/exchange", {
    method: "POST",
    body: { code: raw },
  });
  assert.equal(first.status, 200);

  const again = await request("/user/auth/oauth/exchange", {
    method: "POST",
    body: { code: raw },
  });
  assert.equal(again.status, 401);

  const expired = `oauth-expired-${Date.now().toString(36)}`;
  await OauthCode.create({
    codeHash: hashToken(expired),
    user: userId,
    expiresAt: new Date(Date.now() - 60_000),
  });
  const stale = await request("/user/auth/oauth/exchange", {
    method: "POST",
    body: { code: expired },
  });
  assert.equal(stale.status, 401);

  const missing = await request("/user/auth/oauth/exchange", {
    method: "POST",
    body: {},
  });
  assert.equal(missing.status, 401);
});

test("changing the password ends every other session and issues a fresh access token", async () => {
  const mine = await login();
  const other = await login();

  try {
    const changed = await request("/user/change-password", {
      method: "PUT",
      token: mine.token,
      cookie: mine.cookie,
      body: { currentPassword: password, password: "ChangedTest1", confirmPassword: "ChangedTest1" },
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    assert.ok(changed.json.token, "the current device must receive a fresh access token");
    assert.notEqual(changed.json.token, mine.token);
    assert.ok(
      jwt.decode(changed.json.token).tv > jwt.decode(mine.token).tv,
      "the token version must advance",
    );

    const otherAccess = await request("/user/profile", { token: other.token });
    assert.equal(otherAccess.status, 401, "device B's access token must fail immediately");
    const oldMineAccess = await request("/user/profile", { token: mine.token });
    assert.equal(oldMineAccess.status, 401, "the pre-change access token is stale");
    const freshAccess = await request("/user/profile", { token: changed.json.token });
    assert.equal(freshAccess.status, 200, "the fresh device-A access token works");

    const mineAlive = await request("/user/auth/refresh", {
      method: "POST",
      body: {},
      cookie: mine.cookie,
    });
    assert.equal(mineAlive.status, 200, "the device that changed the password stays signed in");

    const otherDead = await request("/user/auth/refresh", {
      method: "POST",
      body: {},
      cookie: other.cookie,
    });
    assert.equal(otherDead.status, 401, "every other device must be signed out");
  } finally {
    // Later tests sign in with the original fixture password, even when an
    // assertion above fails.
    await User.updateOne(
      { _id: userId },
      { $set: { passwordHash: await bcrypt.hash(password, 10) } },
    );
    await RefreshToken.deleteMany({ user: userId });
  }
});

test("changing the password without a caller cookie still revokes every refresh session", async () => {
  const session = await login();

  try {
    const changed = await request("/user/change-password", {
      method: "PUT",
      token: session.token,
      body: {
        currentPassword: password,
        password: "ChangedNoCookie1",
        confirmPassword: "ChangedNoCookie1",
      },
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    assert.ok(changed.json.token);
    assert.equal(
      await RefreshToken.countDocuments({ user: userId }),
      0,
      "a missing cookie must not leave old refresh rows alive",
    );
    const oldAccess = await request("/user/profile", { token: session.token });
    assert.equal(oldAccess.status, 401);
    const freshAccess = await request("/user/profile", { token: changed.json.token });
    assert.equal(freshAccess.status, 200);
  } finally {
    await User.updateOne(
      { _id: userId },
      { $set: { passwordHash: await bcrypt.hash(password, 10) } },
    );
    await RefreshToken.deleteMany({ user: userId });
  }
});

test("resetting the password invalidates every old access token", async () => {
  const session = await login();
  const code = "123456";
  const newPassword = "ResetTest1";

  try {
    await Otp.findOneAndUpdate(
      { email, purpose: "reset" },
      {
        $set: {
          codeHash: crypto.createHash("sha256").update(code).digest("hex"),
          payload: { email },
          attempts: 0,
          expiresAt: new Date(Date.now() + 60_000),
        },
      },
      { upsert: true },
    );

    const reset = await request("/user/auth/newpassword", {
      method: "POST",
      body: { email, code, password: newPassword, confirmPassword: newPassword },
    });
    assert.equal(reset.status, 200, JSON.stringify(reset.json));
    assert.ok(reset.json.token);

    const oldAccess = await request("/user/profile", { token: session.token });
    assert.equal(oldAccess.status, 401, "old access tokens die after a reset");
    const freshAccess = await request("/user/profile", { token: reset.json.token });
    assert.equal(freshAccess.status, 200);

    const oldRefresh = await request("/user/auth/refresh", {
      method: "POST",
      body: {},
      cookie: session.cookie,
    });
    assert.equal(oldRefresh.status, 401, "old refresh cookies also die");
  } finally {
    await Otp.deleteMany({ email, purpose: "reset" });
    await RefreshToken.deleteMany({ user: userId });
    await User.updateOne(
      { _id: userId },
      { $set: { passwordHash: await bcrypt.hash(password, 10) } },
    );
  }
});
