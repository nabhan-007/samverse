const mongoose = require("mongoose");
const RefreshToken = require("../models/refreshTokenModel");
const User = require("../models/userModel");
const {
  signToken,
  newRefreshToken,
  hashToken,
  REFRESH_DAYS,
  SHORT_DAYS,
} = require("../utils/token");
const { FORBIDDEN, UNAUTHORIZED } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const expiresAt = (remember = true) =>
  new Date(
    Date.now() + (remember ? REFRESH_DAYS : SHORT_DAYS) * 24 * 60 * 60 * 1000,
  );

const store = async (userId, remember) => {
  const raw = newRefreshToken();
  await RefreshToken.create({
    tokenHash: hashToken(raw),
    user: userId,
    remember,
    expiresAt: expiresAt(remember),
  });
  return raw;
};

// A second device is a second row, so signing in there does not end the first.
const issue = async (user, { remember = true } = {}) => ({
  token: signToken(user),
  refreshToken: await store(user._id, remember),
  remember,
});

const rotate = async (raw) => {
  if (!raw || typeof raw !== "string") fail(messages.auth.signInAgain, UNAUTHORIZED);

  const tokenHash = hashToken(raw);
  const now = new Date();
  const next = newRefreshToken();
  const nextHash = hashToken(next);

  let payload;
  const session = await mongoose.startSession();
  try {
    // Revoke and reissue in one transaction: a crash can never leave the user
    // with a dead token and no replacement.
    await session.withTransaction(async () => {
      const record = await RefreshToken.findOneAndUpdate(
        { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
        { $set: { revokedAt: now, replacedBy: nextHash } },
        { returnDocument: "after", session },
      );

      if (!record)
        throw Object.assign(new Error(messages.auth.signInAgain), { status: UNAUTHORIZED });

      const user = await User.findById(record.user)
        .select("-passwordHash")
        .session(session);
      if (!user)
        throw Object.assign(new Error(messages.auth.signInAgain), { status: UNAUTHORIZED });
      if (user.isBlocked)
        throw Object.assign(new Error(messages.auth.accountBlocked), {
          status: FORBIDDEN,
          code: "ACCOUNT_BLOCKED",
        });

      const remember = record.remember !== false;
      await RefreshToken.create(
        [
          {
            tokenHash: nextHash,
            user: user._id,
            remember,
            expiresAt: expiresAt(remember),
          },
        ],
        { session },
      );

      payload = {
        token: signToken(user),
        refreshToken: next,
        remember,
      };
    });
  } catch (err) {
    // The transaction rolled back, so this read sees the state before it. A
    // row that is already revoked means the same token arrived twice: assume
    // one copy was stolen and end every live session for that user.
    const stored = await RefreshToken.findOne({ tokenHash });
    if (stored && (stored.revokedAt || stored.replacedBy)) {
      await RefreshToken.updateMany(
        { user: stored.user, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    } else if (stored && stored.expiresAt <= new Date()) {
      await RefreshToken.deleteOne({ _id: stored._id });
    }
    throw err;
  } finally {
    await session.endSession();
  }

  return payload;
};

const revoke = async (raw) => {
  if (!raw || typeof raw !== "string") return;
  await RefreshToken.deleteOne({ tokenHash: hashToken(raw) });
};

const revokeAll = async (userId) => {
  await RefreshToken.deleteMany({ user: userId });
};

// The device that changed the password keeps its session; every other live
// refresh token ends. With no caller cookie there is nothing to keep, so every
// session ends.
const revokeAllExcept = async (userId, raw) => {
  const filter = { user: userId };
  if (raw) filter.tokenHash = { $ne: hashToken(raw) };
  await RefreshToken.deleteMany(filter);
};

module.exports = { issue, rotate, revoke, revokeAll, revokeAllExcept };
