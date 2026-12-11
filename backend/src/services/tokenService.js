const RefreshToken = require("../models/refreshTokenModel");
const User = require("../models/userModel");
const {
  signToken,
  newRefreshToken,
  hashToken,
  REFRESH_DAYS,
} = require("../utils/token");

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const expiresAt = () =>
  new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);

const store = async (userId) => {
  const raw = newRefreshToken();
  await RefreshToken.create({
    tokenHash: hashToken(raw),
    user: userId,
    expiresAt: expiresAt(),
  });
  return raw;
};

// A second device is a second row, so signing in there does not end the first.
const issue = async (user) => ({
  token: signToken(user),
  refreshToken: await store(user._id),
});

const rotate = async (raw) => {
  if (!raw || typeof raw !== "string") fail("Sign in again", 401);

  const record = await RefreshToken.findOne({ tokenHash: hashToken(raw) });
  if (!record) fail("Sign in again", 401);

  // The same token arriving twice means one of the two copies is stolen.
  // Kill every live session for that user rather than guess which one.
  if (record.revokedAt || record.replacedBy) {
    await RefreshToken.updateMany(
      { user: record.user, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    fail("Sign in again", 401);
  }

  // The TTL index removes expired rows eventually, not on time.
  if (record.expiresAt <= new Date()) {
    await RefreshToken.deleteOne({ _id: record._id });
    fail("Sign in again", 401);
  }

  const user = await User.findById(record.user).select("-passwordHash");
  if (!user) fail("Sign in again", 401);
  if (user.isBlocked) fail("Account blocked", 403);

  const next = newRefreshToken();
  record.revokedAt = new Date();
  record.replacedBy = hashToken(next);
  await record.save();
  await RefreshToken.create({
    tokenHash: record.replacedBy,
    user: user._id,
    expiresAt: expiresAt(),
  });

  return { token: signToken(user), refreshToken: next };
};

const revoke = async (raw) => {
  if (!raw || typeof raw !== "string") return;
  await RefreshToken.deleteOne({ tokenHash: hashToken(raw) });
};

const revokeAll = async (userId) => {
  await RefreshToken.deleteMany({ user: userId });
};

module.exports = { issue, rotate, revoke, revokeAll };
