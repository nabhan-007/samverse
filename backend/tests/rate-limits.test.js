const assert = require("node:assert/strict");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const RateLimitCounter = require("../src/models/rateLimitCounterModel");
const MongoRateLimitStore = require("../src/utils/mongoRateLimitStore");
const {
  authLimiter,
  generalLimiter,
  readLimiter,
  moneyLimiter,
} = require("../src/middlewares/rateLimitMiddleware");
const messages = require("../src/constants/messages");
const authRoutes = require("../src/routes/authRoutes");
const userRoutes = require("../src/routes/userRoutes");
const adminRoutes = require("../src/routes/adminRoutes");
const catalogRoutes = require("../src/routes/catalogRoutes");

let server;
let baseUrl;

const routeHas = (router, method, routePath, handler) => {
  const layer = router.stack.find(
    (item) =>
      item.route &&
      item.route.path === routePath &&
      item.route.methods[method] === true,
  );
  assert.ok(layer, `route ${method.toUpperCase()} ${routePath} is missing`);
  return layer.route.stack.some((item) => item.handle === handler);
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGO_URI);
  }
  await RateLimitCounter.init();
  await RateLimitCounter.deleteMany({});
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
    await RateLimitCounter.deleteMany({});
  }
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("auth limiter covers OAuth, refresh and credential-change routes", () => {
  for (const routePath of ["/google", "/google/callback"]) {
    assert.ok(routeHas(authRoutes, "get", routePath, authLimiter), routePath);
  }
  assert.equal(
    authRoutes.stack.find(
      (item) => item.route && item.route.path.startsWith("/facebook"),
    ),
    undefined,
    "facebook routes must be gone",
  );
  assert.ok(routeHas(authRoutes, "post", "/oauth/exchange", authLimiter));
  assert.ok(routeHas(authRoutes, "post", "/refresh", authLimiter));
  assert.ok(routeHas(userRoutes, "put", "/change-password", authLimiter));
  assert.ok(routeHas(userRoutes, "post", "/email-change", authLimiter));
  assert.ok(routeHas(userRoutes, "post", "/email-change/verify", authLimiter));
});

test("catalog routes carry the read limiter", () => {
  assert.ok(catalogRoutes.stack.some((layer) => layer.handle === readLimiter));
});

test("money limiter covers checkout-start routes and leaves post-payment routes out", () => {
  for (const routePath of [
    "/coupons/quote",
    "/coupons/applicable",
    "/checkout",
    "/payments/razorpay/order",
    "/payments/wallet/pay",
  ]) {
    assert.ok(routeHas(userRoutes, "post", routePath, moneyLimiter), routePath);
  }
  for (const routePath of ["/payments/razorpay/verify", "/payments/razorpay/cancel"]) {
    assert.ok(!routeHas(userRoutes, "post", routePath, moneyLimiter), routePath);
  }
});

test("money limiter is keyed per shopper and enforces its 60 request budget", async () => {
  const express = require("express");
  const mini = express();
  mini.post(
    "/limited",
    (req, res, next) => {
      req.user = { _id: req.get("x-user") || "" };
      next();
    },
    moneyLimiter,
    (req, res) => res.json({ ok: true }),
  );
  const extra = mini.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    extra.once("listening", resolve);
    extra.once("error", reject);
  });
  const url = `http://127.0.0.1:${extra.address().port}/limited`;
  const previous = process.env.RATE_LIMIT_DISABLED;
  process.env.RATE_LIMIT_DISABLED = "false";
  try {
    const anon = await fetch(url, { method: "POST" });
    assert.equal(anon.status, 200, "IP fallback path works");
    for (let attempt = 1; attempt <= 60; attempt += 1) {
      const response = await fetch(url, { method: "POST", headers: { "x-user": "shopper-a" } });
      assert.equal(response.status, 200, `attempt ${attempt}`);
    }
    const stored = await RateLimitCounter.findById("money:user:shopper-a").lean();
    assert.ok(stored, "counter row persisted in Mongo");
    assert.equal(stored.totalHits, 60);
    assert.ok(stored.resetAt > new Date(), "window reset is in the future");

    const fresh = new MongoRateLimitStore("money:");
    fresh.init({ windowMs: 15 * 60 * 1000 });
    const bumped = await fresh.increment("user:shopper-a");
    assert.equal(bumped.totalHits, 61, "a fresh store keeps the persisted count");
    assert.ok(bumped.resetTime instanceof Date);
    assert.ok(bumped.resetTime > new Date(), "date literal stays a future date");

    const blocked = await fetch(url, { method: "POST", headers: { "x-user": "shopper-a" } });
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).message, messages.common.tooManyRequests);
    const other = await fetch(url, { method: "POST", headers: { "x-user": "shopper-b" } });
    assert.equal(other.status, 200, "another shopper is not throttled");
  } finally {
    process.env.RATE_LIMIT_DISABLED = previous;
    extra.closeAllConnections?.();
    await new Promise((resolve) => extra.close(resolve));
  }
});

test("admin non-GET routes carry the general limiter, login keeps authLimiter", () => {
  assert.ok(routeHas(adminRoutes, "post", "/auth/login", authLimiter));
  assert.ok(!routeHas(adminRoutes, "post", "/auth/login", generalLimiter));
  const generalIndex = adminRoutes.stack.findIndex(
    (layer) => layer.handle === generalLimiter,
  );
  const loginIndex = adminRoutes.stack.findIndex(
    (layer) => layer.route && layer.route.path === "/auth/login",
  );
  assert.ok(generalIndex > -1, "general limiter middleware is missing");
  assert.ok(generalIndex > loginIndex, "login must stay outside the general bucket");
});

test("auth limiter returns 429 after its budget on refresh", async () => {
  const previous = process.env.RATE_LIMIT_DISABLED;
  process.env.RATE_LIMIT_DISABLED = "false";
  await RateLimitCounter.deleteMany({});
  try {
    for (let attempt = 1; attempt <= 50; attempt += 1) {
      const response = await fetch(`${baseUrl}/user/auth/refresh`, { method: "POST" });
      assert.equal(response.status, 401, `attempt ${attempt}`);
    }
    const blocked = await fetch(`${baseUrl}/user/auth/refresh`, { method: "POST" });
    assert.equal(blocked.status, 429);
    const json = await blocked.json();
    assert.equal(json.message, messages.common.tooManyAttempts);
  } finally {
    process.env.RATE_LIMIT_DISABLED = previous;
  }
});

test("store get hides expired rows and resetAll clears only its escaped prefix", async () => {
  const store = new MongoRateLimitStore("unit.a:");
  store.init({ windowMs: 60_000 });
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);
  await RateLimitCounter.create([
    { _id: "unit.a:live", totalHits: 3, resetAt: future },
    { _id: "unit.a:old", totalHits: 9, resetAt: past },
    { _id: "unitXa:live", totalHits: 4, resetAt: future },
  ]);
  try {
    assert.equal(await store.get("old"), undefined, "expired row is invisible before TTL cleanup");
    assert.equal((await store.get("live")).totalHits, 3);
    await store.resetAll();
    assert.equal(
      await RateLimitCounter.countDocuments({ _id: { $in: ["unit.a:live", "unit.a:old"] } }),
      0,
    );
    assert.ok(
      await RateLimitCounter.findById("unitXa:live"),
      "the dot in the prefix must not match another prefix",
    );
  } finally {
    await RateLimitCounter.deleteMany({ _id: { $in: ["unit.a:live", "unit.a:old", "unitXa:live"] } });
  }
});

test("increment retries once after a duplicate-key upsert race", async (t) => {
  const store = new MongoRateLimitStore("race:");
  store.init({ windowMs: 60_000 });
  const resetAt = new Date(Date.now() + 60_000);
  let calls = 0;
  t.mock.method(RateLimitCounter, "findOneAndUpdate", async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error("duplicate key"), { code: 11000 });
    return { totalHits: 7, resetAt };
  });
  const result = await store.increment("key");
  assert.equal(calls, 2);
  assert.equal(result.totalHits, 7);
  assert.equal(result.resetTime, resetAt);
});

test("concurrent first hits on one key both count", async () => {
  const store = new MongoRateLimitStore("parallel:");
  store.init({ windowMs: 60_000 });
  await RateLimitCounter.deleteOne({ _id: "parallel:first" });
  const results = await Promise.all([
    store.increment("first"),
    store.increment("first"),
  ]);
  assert.deepEqual(
    results.map((row) => row.totalHits).sort((a, b) => a - b),
    [1, 2],
  );
  assert.equal((await store.get("first")).totalHits, 2);
  await store.resetKey("first");
});
