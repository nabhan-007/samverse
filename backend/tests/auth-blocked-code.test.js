const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const authService = require("../src/services/authService");
const User = require("../src/models/userModel");
const RefreshToken = require("../src/models/refreshTokenModel");
const RevokedToken = require("../src/models/revokedTokenModel");
const protect = require("../src/middlewares/authMiddleware");
const tokenService = require("../src/services/tokenService");
const { signToken } = require("../src/utils/token");
const messages = require("../src/constants/messages");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const userIds = [];

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
});

after(async () => {
  if (userIds.length) {
    await RefreshToken.deleteMany({ user: { $in: userIds } });
    await User.deleteMany({ _id: { $in: userIds } });
  }
  await mongoose.disconnect();
});

const protectWith = (token) =>
  new Promise((resolve) => {
    const res = {
      statusCode: 0,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        resolve(this);
        return this;
      },
    };
    protect({ headers: { authorization: `Bearer ${token}` } }, res, (err) => {
      resolve({ statusCode: 0, body: null, nextError: err });
    });
  });

test("a blocked account gets a stable ACCOUNT_BLOCKED code on protected routes", async () => {
  const user = await User.create({
    name: "Blocked Shopper",
    email: `blocked-${suffix}@samverse.test`,
    phone: null,
    passwordHash: "x",
    emailVerified: true,
    isBlocked: true,
  });
  userIds.push(user._id);
  const token = signToken(user);

  const result = await protectWith(token);

  assert.equal(result.statusCode, 403);
  assert.equal(result.body.message, messages.auth.accountBlocked);
  assert.equal(result.body.code, "ACCOUNT_BLOCKED");
});

test("a stale or revoked token on a blocked account returns 401 before revealing the block", async () => {
  const user = await User.create({
    name: "Blocked Revoked",
    email: `blocked-revoked-${suffix}@samverse.test`,
    phone: null,
    passwordHash: "x",
    emailVerified: true,
    isBlocked: true,
  });
  userIds.push(user._id);

  const stale = signToken({ _id: user._id, role: "user", tokenVersion: 5 });
  const staleResult = await protectWith(stale);
  assert.equal(staleResult.statusCode, 401);
  assert.equal(staleResult.body.message, messages.auth.invalidToken);

  const live = signToken(user);
  await tokenService.revokeAccess(live);
  try {
    const revokedResult = await protectWith(live);
    assert.equal(revokedResult.statusCode, 401);
    assert.equal(revokedResult.body.message, messages.auth.invalidToken);
  } finally {
    await RevokedToken.deleteMany({ jti: jwt.decode(live).jti });
  }
});

test("a blocked account reveals its status only after the password matches", async () => {
  const password = "CorrectPass1";
  const user = await User.create({
    name: "Blocked Login",
    email: `blocked-login-${suffix}@samverse.test`,
    phone: null,
    passwordHash: await bcrypt.hash(password, 4),
    emailVerified: true,
    isBlocked: true,
  });
  userIds.push(user._id);

  await assert.rejects(
    authService.login({ email: user.email, password: "WrongPass1" }),
    (err) => err.status === 401 && err.message === messages.auth.invalidCredentials,
  );
  await assert.rejects(
    authService.login({ email: user.email, password }),
    (err) => err.status === 403 && err.message === messages.auth.accountBlockedSupport,
  );
});

test("refresh rotation carries ACCOUNT_BLOCKED when the account is blocked mid-session", async () => {
  const user = await User.create({
    name: "Blocked Mid Session",
    email: `blocked-rotate-${suffix}@samverse.test`,
    phone: null,
    passwordHash: "x",
    emailVerified: true,
  });
  userIds.push(user._id);
  const { refreshToken } = await tokenService.issue(user);
  await User.updateOne({ _id: user._id }, { $set: { isBlocked: true } });

  await assert.rejects(
    tokenService.rotate(refreshToken),
    (err) =>
      err.status === 403 &&
      err.code === "ACCOUNT_BLOCKED" &&
      err.message === messages.auth.accountBlocked,
  );
});
