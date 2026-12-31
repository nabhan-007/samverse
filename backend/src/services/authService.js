const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/userModel");
const { normalizePhone } = require("../utils/phone");
const otpService = require("./otpService");
const tokenService = require("./tokenService");
const offerService = require("./offerService");
const {
  CONFLICT,
  FORBIDDEN,
  NOT_FOUND,
  TOO_MANY_REQUESTS,
  UNAUTHORIZED,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

// Hash of a random throwaway value; only used to equalise login timing.
const DUMMY_HASH = bcrypt.hashSync("samverse-dummy-timing-password", 10);

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const requestSignup = async ({ name, email, phone, password, referral }) => {
  const existing = await User.findOne({ email });
  if (existing) fail(messages.auth.emailRegistered, CONFLICT);

  const passwordHash = await bcrypt.hash(password, 10);
  return otpService.issue({
    email,
    purpose: "signup",
    payload: {
      name,
      email,
      phone: normalizePhone(phone),
      passwordHash,
      referral: typeof referral === "string" ? referral.trim() : "",
    },
  });
};

const verifySignup = async ({ email, code }) => {
  const payload = await otpService.verify({ email, purpose: "signup", code });

  if (await User.findOne({ email })) fail(messages.auth.emailRegistered, CONFLICT);

  // A live referral is only recorded at signup; the reward and the usage
  // counter are deferred to the user's first order with a positive total.
  let user;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const offer = payload.referral
        ? await offerService.findReferral(payload.referral, session)
        : null;
      const referral =
        offer &&
        offerService.statusOf(offer) === "live" &&
        (offer.maxUses == null || (offer.usedCount || 0) < offer.maxUses)
          ? offer
          : null;
      const [created] = await User.create(
        [
          {
            name: payload.name,
            email: payload.email,
            phone: payload.phone,
            passwordHash: payload.passwordHash,
            emailVerified: true,
            referralOffer: referral?._id || null,
            referralCode: referral?.code || "",
          },
        ],
        { session },
      );
      user = created;
    });
  } finally {
    await session.endSession();
  }

  return {
    ...(await tokenService.issue(user)),
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar?.url || null,
      walletBalance: user.walletBalance || 0,
    },
  };
};

const resendSignup = async ({ email }) =>
  otpService.resend({ email, purpose: "signup" });

const requestReset = async ({ email }) => {
  const user = await User.findOne({ email });
  if (!user) return { email, expiresIn: otpService.TTL_SECONDS };

  try {
    return await otpService.issue({
      email,
      purpose: "reset",
      payload: { email },
      awaitMail: false,
    });
  } catch (err) {
    // Swallow the cooldown so a repeated request looks identical for
    // registered and unregistered emails; the existing code stays valid.
    if (err.status === TOO_MANY_REQUESTS) {
      return { email, expiresIn: otpService.TTL_SECONDS };
    }
    throw err;
  }
};

const checkReset = async ({ email, code }) => {
  await otpService.verify({ email, purpose: "reset", code, consume: false });
  return { email };
};

const resetPassword = async ({ email, code, password }) => {
  await otpService.verify({ email, purpose: "reset", code });

  const user = await User.findOne({ email });
  if (!user) fail(messages.auth.noAccount, NOT_FOUND);
  if (user.isBlocked) fail(messages.auth.accountBlockedSupport, FORBIDDEN);

  const passwordHash = await bcrypt.hash(password, 10);
  // Changing the password ends every existing session atomically with the
  // tokenVersion bump, so no refresh can mint a token in between.
  const session = await mongoose.startSession();
  let updated;
  try {
    await session.withTransaction(async () => {
      updated = await User.findByIdAndUpdate(
        user._id,
        { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
        { returnDocument: "after", session },
      );
      if (!updated) fail(messages.auth.noAccount, NOT_FOUND);
      await tokenService.revokeAll(updated._id, session);
    });
  } finally {
    await session.endSession();
  }

  return {
    ...(await tokenService.issue(updated)),
    user: {
      id: updated._id,
      name: updated.name,
      email: updated.email,
      role: updated.role,
      avatar: updated.avatar?.url || null,
    },
  };
};

const login = async ({ email, password, remember = true }) => {
  const user = await User.findOne({ email });
  if (!user) {
    // Spend the same bcrypt work on unknown emails so response time does not
    // reveal whether an account exists.
    await bcrypt.compare(String(password ?? ""), DUMMY_HASH);
    fail(messages.auth.invalidCredentials, UNAUTHORIZED);
  }
  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) fail(messages.auth.invalidCredentials, UNAUTHORIZED);
  if (user.isBlocked) fail(messages.auth.accountBlockedSupport, FORBIDDEN);

  return {
    ...(await tokenService.issue(user, { remember })),
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar?.url || null,
    },
  };
};

module.exports = {
  requestSignup,
  verifySignup,
  resendSignup,
  requestReset,
  checkReset,
  resetPassword,
  login,
};
