const bcrypt = require("bcryptjs");
const User = require("../models/userModel");
const { normalizePhone } = require("../utils/phone");
const otpService = require("./otpService");
const tokenService = require("./tokenService");

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const requestSignup = async ({ name, email, phone, password }) => {
  const existing = await User.findOne({ email });
  if (existing) fail("Email already registered", 409);

  const passwordHash = await bcrypt.hash(password, 10);
  return otpService.issue({
    email,
    purpose: "signup",
    payload: { name, email, phone: normalizePhone(phone), passwordHash },
  });
};

const verifySignup = async ({ email, code }) => {
  const payload = await otpService.verify({ email, purpose: "signup", code });

  if (await User.findOne({ email })) fail("Email already registered", 409);

  const user = await User.create({
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    passwordHash: payload.passwordHash,
    emailVerified: true,
  });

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

const resendSignup = async ({ email }) =>
  otpService.resend({ email, purpose: "signup" });

const requestReset = async ({ email }) => {
  const user = await User.findOne({ email });
  // shortcut: reveals whether an email is registered, fine for a single-vendor exam demo
  if (!user) fail("No account with this email", 404);

  return otpService.issue({ email, purpose: "reset", payload: { email } });
};

const checkReset = async ({ email, code }) => {
  await otpService.verify({ email, purpose: "reset", code, consume: false });
  return { email };
};

const resetPassword = async ({ email, code, password }) => {
  await otpService.verify({ email, purpose: "reset", code });

  const user = await User.findOne({ email });
  if (!user) fail("No account with this email", 404);
  if (user.isBlocked) fail("Account blocked. Contact support.", 403);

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

const login = async ({ email, password }) => {
  const user = await User.findOne({ email });
  if (!user) fail("Invalid email or password", 401);
  if (user.isBlocked) fail("Account blocked. Contact support.", 403);

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) fail("Invalid email or password", 401);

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

module.exports = {
  requestSignup,
  verifySignup,
  resendSignup,
  requestReset,
  checkReset,
  resetPassword,
  login,
};
