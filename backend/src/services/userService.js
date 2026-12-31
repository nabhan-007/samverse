const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/userModel");
const Address = require("../models/addressModel");
const otpService = require("./otpService");
const pinService = require("./pinService");
const tokenService = require("./tokenService");
const { signToken } = require("../utils/token");
const imageStore = require("../utils/imageStore");
const mailer = require("../utils/mailer");
const { normalizePhone } = require("../utils/phone");
const {
  BAD_REQUEST,
  CONFLICT,
  FORBIDDEN,
  NOT_FOUND,
  UNAUTHORIZED,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  avatar: user.avatar?.url || null,
  provider: user.provider,
  emailVerified: user.emailVerified,
  createdAt: user.createdAt,
});

const getProfile = async (userId) => {
  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);
  return publicUser(user);
};

const updateProfile = async (userId, { name, phone }) => {
  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);

  user.name = name;
  user.phone = phone ? normalizePhone(phone) : null;
  await user.save();

  return publicUser(user);
};

const updateAvatar = async (userId, file) => {
  if (!file) fail(messages.user.chooseImage, BAD_REQUEST);

  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);

  const previous = user.avatar?.publicId;
  user.avatar = await imageStore.save({ buffer: file.buffer, mimetype: file.mimetype });
  await user.save();

  if (previous) await imageStore.remove(previous).catch(() => {});

  return publicUser(user);
};

const changePassword = async (userId, { currentPassword, password, refreshToken }) => {
  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);

  if (user.provider !== "local")
    fail(messages.user.oauthPassword(user.provider), BAD_REQUEST);

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) fail(messages.user.wrongPassword, UNAUTHORIZED);

  const passwordHash = await bcrypt.hash(password, 10);
  // Bump the token version and revoke the other refresh rows in one
  // transaction, so no refresh can slip through between the two writes.
  const session = await mongoose.startSession();
  let token;
  try {
    await session.withTransaction(async () => {
      const updated = await User.findByIdAndUpdate(
        user._id,
        { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
        { returnDocument: "after", session },
      );
      if (!updated) fail(messages.common.userNotFound, NOT_FOUND);

      // Every other device signed in with the old password ends; this one stays.
      await tokenService.revokeAllExcept(updated._id, refreshToken, session);
      token = signToken(updated);
    });
  } finally {
    await session.endSession();
  }
  return token;
};

const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

const requireNormalizedEmail = (email) => {
  const normalized = normalizeEmail(email);
  if (!normalized) fail(messages.validation.emailInvalid, BAD_REQUEST);
  return normalized;
};

const requestEmailChange = async (userId, { email, currentPassword }) => {
  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);

  if (user.provider !== "local")
    fail(messages.user.oauthPassword(user.provider), BAD_REQUEST);

  const matches = await bcrypt.compare(String(currentPassword ?? ""), user.passwordHash);
  if (!matches) fail(messages.user.wrongPassword, UNAUTHORIZED);

  const normalizedEmail = requireNormalizedEmail(email);

  if (normalizedEmail === user.email)
    fail(messages.user.sameEmail, BAD_REQUEST);

  if (await User.findOne({ email: normalizedEmail }))
    fail(messages.auth.emailRegistered, CONFLICT);

  return otpService.issue({
    email: normalizedEmail,
    purpose: "email-change",
    payload: { userId: String(user._id) },
  });
};

const confirmEmailChange = async (
  userId,
  { email, code, currentPassword, refreshToken },
) => {
  const user = await User.findById(userId);
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);

  if (user.provider !== "local")
    fail(messages.user.oauthPassword(user.provider), BAD_REQUEST);

  const matches = await bcrypt.compare(String(currentPassword ?? ""), user.passwordHash);
  if (!matches) fail(messages.user.wrongPassword, UNAUTHORIZED);

  const normalizedEmail = requireNormalizedEmail(email);

  if (await User.findOne({ email: normalizedEmail }))
    fail(messages.auth.emailRegistered, CONFLICT);

  // Scope the code to the requesting user in the query so another account's
  // code is neither accepted nor consumed by this request.
  await otpService.verify({
    email: normalizedEmail,
    purpose: "email-change",
    code,
    ownerId: String(userId),
    filter: { "payload.userId": String(userId) },
  });

  const oldEmail = user.email;
  user.email = normalizedEmail;
  user.emailVerified = true;
  await user.save();

  await mailer.sendEmailChangedMail(oldEmail, normalizedEmail).catch((err) => {
    console.error("[mail] email-change notice failed", err);
  });

  // Changing the sign-in email ends every other session.
  if (refreshToken) await tokenService.revokeAllExcept(user._id, refreshToken);
  else await tokenService.revokeAll(user._id);

  return publicUser(user);
};

const listAddresses = async (userId) =>
  Address.find({ userId }).sort({ isDefault: -1, createdAt: -1 });

// Reject PIN codes the India Post directory does not know. Directory outages
// fail open so a third-party hiccup never blocks saving an address; the state
// then stays as it was instead of being wiped.
const verifyPinOrOpen = async (pin) => {
  if (!pin) return null;
  try {
    return await pinService.lookupPin(pin);
  } catch (err) {
    if (err.status === NOT_FOUND) fail(messages.pin.notFound, BAD_REQUEST);
    return null;
  }
};

const normaliseDefault = async (userId, addressId) => {
  await Address.updateMany(
    { userId, _id: { $ne: addressId } },
    { isDefault: false },
  );
};

const createAddress = async (userId, body) => {
  const lookup = await verifyPinOrOpen(body.pin);
  const count = await Address.countDocuments({ userId });
  const isDefault = body.isDefault === true || count === 0;

  const address = await Address.create({
    ...body,
    // the directory is the only source of state; coupons read it
    state: lookup?.state || null,
    phone: normalizePhone(body.phone),
    userId,
    isDefault,
  });
  if (isDefault) await normaliseDefault(userId, address._id);

  return address;
};

const updateAddress = async (userId, addressId, body) => {
  const address = await Address.findOne({ _id: addressId, userId });
  if (!address) fail(messages.common.addressNotFound, NOT_FOUND);

  const pinChanged = body.pin !== undefined && body.pin !== address.pin;
  const lookup = pinChanged ? await verifyPinOrOpen(body.pin) : null;

  // only these fields may change - body.userId must never be copied
  const fields = ["name", "label", "address", "city", "pin", "phone"];
  for (const key of fields)
    if (body[key] !== undefined)
      address[key] = key === "phone" ? normalizePhone(body[key]) : body[key];
  if (lookup?.state) address.state = lookup.state;
  if (typeof body.isDefault === "boolean") address.isDefault = body.isDefault;

  await address.save();

  if (address.isDefault) await normaliseDefault(userId, address._id);
  else if (!(await Address.exists({ userId, isDefault: true }))) {
    // unchecking the only default would leave none; keep exactly one
    address.isDefault = true;
    await address.save();
  }

  return address;
};

const deleteAddress = async (userId, addressId) => {
  const address = await Address.findOneAndDelete({
    _id: addressId,
    userId,
  });
  if (!address) fail(messages.common.addressNotFound, NOT_FOUND);

  if (address.isDefault) {
    const next = await Address.findOne({ userId }).sort({ createdAt: -1 });
    if (next) {
      next.isDefault = true;
      await next.save();
    }
  }
};

module.exports = {
  getProfile,
  updateProfile,
  updateAvatar,
  changePassword,
  requestEmailChange,
  confirmEmailChange,
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
};
