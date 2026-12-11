const assert = require("node:assert/strict");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { after, before, test } = require("node:test");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const app = require("../src/app");
const RefreshToken = require("../src/models/refreshTokenModel");
const User = require("../src/models/userModel");

const email = `refresh-${Date.now().toString(36)}@samverse.test`;
const password = "RefreshTest1";

let server;
let baseUrl;
let userId;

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

const login = async () => {
  const { status, json } = await request("/user/auth/login", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.ok(json.token, "login must return an access token");
  assert.ok(json.refreshToken, "login must return a refresh token");
  return json;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), RefreshToken.init()]);

  const user = await User.create({
    name: "Refresh Test",
    email,
    phone: null,
    passwordHash: await bcrypt.hash(password, 10),
    emailVerified: true,
  });
  userId = user._id;

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (mongoose.connection.readyState !== 0) {
    await RefreshToken.deleteMany({ user: userId });
    await User.deleteMany({ _id: userId });
  }
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("login hands out a 15 minute access token and a refresh token", async () => {
  const { token, refreshToken } = await login();

  const payload = jwt.decode(token);
  assert.equal(payload.exp - payload.iat, 15 * 60);

  const profile = await request("/user/profile", { token });
  assert.equal(profile.status, 200);
  assert.equal(profile.json.data.email, email);

  const stored = await RefreshToken.findOne({ user: userId });
  assert.ok(stored, "the refresh token must be stored");
  assert.notEqual(stored.tokenHash, refreshToken, "raw token must not be stored");
});

test("refresh swaps the pair and the old token stops working", async () => {
  const { refreshToken: first } = await login();

  const rotated = await request("/user/auth/refresh", {
    method: "POST",
    body: { refreshToken: first },
  });
  assert.equal(rotated.status, 200, JSON.stringify(rotated.json));
  assert.ok(rotated.json.token);
  assert.notEqual(rotated.json.refreshToken, first);

  const profile = await request("/user/profile", { token: rotated.json.token });
  assert.equal(profile.status, 200);

  const replay = await request("/user/auth/refresh", {
    method: "POST",
    body: { refreshToken: first },
  });
  assert.equal(replay.status, 401);
});

test("replaying a rotated token ends every session for that user", async () => {
  const { refreshToken: first } = await login();

  const rotated = await request("/user/auth/refresh", {
    method: "POST",
    body: { refreshToken: first },
  });
  assert.equal(rotated.status, 200);

  // The stale copy arrives again: assume it was stolen.
  await request("/user/auth/refresh", {
    method: "POST",
    body: { refreshToken: first },
  });

  const survivor = await request("/user/auth/refresh", {
    method: "POST",
    body: { refreshToken: rotated.json.refreshToken },
  });
  assert.equal(survivor.status, 401, "the live token must be revoked too");

  const live = await RefreshToken.countDocuments({ user: userId, revokedAt: null });
  assert.equal(live, 0);
});

test("logout deletes the refresh token", async () => {
  const { refreshToken } = await login();

  const out = await request("/user/auth/logout", {
    method: "POST",
    body: { refreshToken },
  });
  assert.equal(out.status, 200);

  const reuse = await request("/user/auth/refresh", {
    method: "POST",
    body: { refreshToken },
  });
  assert.equal(reuse.status, 401);
});

test("a junk refresh token is rejected without a session", async () => {
  const out = await request("/user/auth/refresh", {
    method: "POST",
    body: { refreshToken: "not-a-real-token" },
  });
  assert.equal(out.status, 401);

  const empty = await request("/user/auth/refresh", { method: "POST", body: {} });
  assert.equal(empty.status, 401);
});
