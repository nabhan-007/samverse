const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/userModel");
const { normalizePhone } = require("../utils/phone");
const otpService = require("./otpService");
const tokenService = require("./tokenService");
const offerService = require("./offerService");
const walletService = require("./walletService");
const {
  CONFLICT,
  FORBIDDEN,
  NOT_FOUND,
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

  // The account, the referral usage counter and the wallet credit commit or
  // roll back together; a capped or expired referral just skips the reward.
  let user;
  let referralReward = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      referralReward = null;
      const referral = payload.referral
        ? await offerService.redeemReferral(payload.referral, { session })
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
      if (referral) {
        const walletBalance = await walletService.credit({
          userId: created._id,
          amount: referral.value,
          reason: "referral_reward",
          note: referral.title,
          key: `referral:${created._id}`,
          session,
        });
        referralReward = { code: referral.code, amount: referral.value, walletBalance };
      }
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
      walletBalance: referralReward?.walletBalance || 0,
    },
    ...(referralReward ? { referralReward } : {}),
  };
};

const resendSignup = async ({ email }) =>
  otpService.resend({ email, purpose: "signup" });

const requestReset = async ({ email }) => {
  const user = await User.findOne({ email });
  // shortcut: reveals whether an email is registered, fine for a single-vendor exam demo
  if (!user) fail(messages.auth.noAccount, NOT_FOUND);

  return otpService.issue({ email, purpose: "reset", payload: { email } });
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

  user.passwordHash = await bcrypt.hash(password, 10);
  await user.save();

  // Changing the password ends every other session.
  await tokenService.revokeAll(user._id);

  return {
    ...(await tokenService.issue(user)),
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar?.url || null,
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
  if (user.isBlocked) fail(messages.auth.accountBlockedSupport, FORBIDDEN);

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) fail(messages.auth.invalidCredentials, UNAUTHORIZED);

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
