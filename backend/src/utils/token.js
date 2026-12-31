const jwt = require("jsonwebtoken");
const crypto = require("node:crypto");

// Short enough that a leaked access token goes stale on its own, long enough
// that a normal visit never notices the renewal.
const ACCESS_TTL = "15m";
const REFRESH_DAYS = 30;
// Unchecked "Remember me" keeps the session cookie alive for a day only.
const SHORT_DAYS = 1;

const signToken = (user) =>
  jwt.sign(
    {
      id: user._id,
      role: user.role,
      jti: crypto.randomUUID(),
      tv: user.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TTL },
  );

// Opaque on purpose: the server only ever compares the hash, so the raw value
// is useless in a database dump.
const newRefreshToken = () => crypto.randomBytes(32).toString("base64url");

const hashToken = (raw) =>
  crypto.createHash("sha256").update(raw).digest("hex");

module.exports = {
  signToken,
  newRefreshToken,
  hashToken,
  ACCESS_TTL,
  REFRESH_DAYS,
  SHORT_DAYS,
};
