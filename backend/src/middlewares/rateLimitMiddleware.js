const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const messages = require("../constants/messages");

// One bucket for every credential and OTP endpoint. A normal shopper never
// comes close; a script guessing passwords or codes is stopped in seconds.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-7",
  legacyHeaders: false,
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
  skip: (req) =>
    process.env.NODE_ENV === "test" ||
    ["GET", "HEAD", "OPTIONS"].includes(req.method),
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
  skip: (req) => process.env.NODE_ENV === "test",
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
  skip: (req) => process.env.NODE_ENV === "test",
  keyGenerator: (req) =>
    req.user?._id ? `user:${req.user._id}` : ipKeyGenerator(req.ip),
  message: {
    success: false,
    message: messages.common.tooManyRequests,
  },
});

module.exports = { authLimiter, generalLimiter, readLimiter, moneyLimiter };
