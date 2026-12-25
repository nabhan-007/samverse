const { rateLimit } = require("express-rate-limit");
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

module.exports = { authLimiter, generalLimiter };
