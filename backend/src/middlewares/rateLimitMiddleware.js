const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const messages = require("../constants/messages");
const MongoRateLimitStore = require("../utils/mongoRateLimitStore");
const { readRefresh, scopeOf } = require("../utils/authCookies");
const { hashToken } = require("../utils/token");

// Only tests/test.env sets this; the double gate means a stray flag or a
// leaked NODE_ENV=test alone can never turn limiting off in a deployment.
const limitingDisabled = () =>
  process.env.NODE_ENV === "test" &&
  process.env.RATE_LIMIT_DISABLED === "true";

// One bucket for every credential and OTP endpoint except refresh. A normal
// shopper never comes close; a script guessing passwords or codes is stopped
// in seconds.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("auth:"),
  skip: limitingDisabled,
  message: {
    success: false,
    message: messages.common.tooManyAttempts,
  },
});

// Admin sign-in has its own per-IP-and-account bucket, so shopper auth
// traffic cannot lock staff out and a script cannot spray one account. A
// separate per-IP ceiling stops one caller rotating email addresses; there is
// deliberately no email-only lock, which would let anyone lock out the admin.
const adminLoginIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("admin-login-ip:"),
  skip: limitingDisabled,
  message: {
    success: false,
    message: messages.common.tooManyAttempts,
  },
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("admin-login:"),
  skip: limitingDisabled,
  keyGenerator: (req) => {
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 254);
    return `${ipKeyGenerator(req.ip)}:${email}`;
  },
  message: {
    success: false,
    message: messages.common.tooManyAttempts,
  },
});

// A page reload spends one refresh per signed-in browser, so the refresh
// budget is keyed by the opaque token (a shared NAT never collides). Invalid
// or missing cookies fall back to the IP, and a separate IP ceiling stops a
// flood of made-up tokens.
const REFRESH_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const refreshIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("refresh-ip:"),
  skip: limitingDisabled,
  message: {
    success: false,
    message: messages.common.tooManyAttempts,
  },
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("refresh:"),
  skip: limitingDisabled,
  keyGenerator: (req) => {
    const token = readRefresh(req, scopeOf(req.body));
    return token && REFRESH_TOKEN.test(token)
      ? `token:${hashToken(token)}`
      : ipKeyGenerator(req.ip);
  },
  message: {
    success: false,
    message: messages.common.tooManyAttempts,
  },
});

// Broad bucket for cart, checkout and the other write routes: an anonymous
// script can otherwise create guest carts, and checkout can be spammed, with
// no limit. Safe methods pass, so normal browsing is never throttled.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("general:"),
  skip: (req) =>
    limitingDisabled() || ["GET", "HEAD", "OPTIONS"].includes(req.method),
  message: {
    success: false,
    message: messages.common.tooManyRequests,
  },
});

// Public catalog reads carry no credentials, so a high ceiling stops scrapers
// without getting in the way of normal browsing or cached page loads.
const readLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("read:"),
  skip: limitingDisabled,
  message: {
    success: false,
    message: messages.common.tooManyRequests,
  },
});

// Stricter bucket for quote, checkout and payment-start endpoints: these
// re-check pricing/stock or hit the gateway and should not be spammable.
// Keyed per shopper so a shared IP (campus/office NAT) does not throttle
// everyone, with the normalized IP as fallback. Post-payment verify/cancel
// stay outside this bucket so coupon traffic can never block a paid order.
const moneyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("money:"),
  skip: limitingDisabled,
  keyGenerator: (req) =>
    req.user?._id ? `user:${req.user._id}` : ipKeyGenerator(req.ip),
  message: {
    success: false,
    message: messages.common.tooManyRequests,
  },
});

// PIN lookups hit two public directories, so each signed-in user gets a small
// budget. Keyed per user so a shared IP does not throttle everyone.
const pinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore("pin:"),
  skip: limitingDisabled,
  keyGenerator: (req) =>
    req.user?._id ? `user:${req.user._id}` : ipKeyGenerator(req.ip),
  message: {
    success: false,
    message: messages.common.tooManyRequests,
  },
});

module.exports = {
  authLimiter,
  adminLoginIpLimiter,
  adminLoginLimiter,
  generalLimiter,
  readLimiter,
  moneyLimiter,
  pinLimiter,
  refreshLimiter,
  refreshIpLimiter,
};
