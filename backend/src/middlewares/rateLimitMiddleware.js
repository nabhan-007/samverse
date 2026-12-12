const { rateLimit } = require("express-rate-limit");

// One bucket for every credential and OTP endpoint. A normal shopper never
// comes close; a script guessing passwords or codes is stopped in seconds.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many attempts. Wait a few minutes and try again.",
  },
});

module.exports = { authLimiter };
