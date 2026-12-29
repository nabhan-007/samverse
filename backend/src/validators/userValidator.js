const { isPhone } = require("../utils/phone");
const messages = require("../constants/messages");

const isEmail = (v) =>
  typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const isPin = (v) => typeof v === "string" && /^\d{6}$/.test(v);
const isCode = (v) => typeof v === "string" && /^\d{6}$/.test(v);
const isName = (v) => typeof v === "string" && /^[\p{L} ]+$/u.test(v.trim());

const passwordError = (password) => {
  if (typeof password !== "string" || password.length < 8)
    return messages.validation.passwordMin;
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password))
    return messages.validation.passwordMix;
  return "";
};

const validateProfileUpdate = ({ name, phone }) => {
  const errors = {};

  if (typeof name !== "string" || name.trim().length < 3)
    errors.name = messages.validation.nameMin3;
  else if (/\d/.test(name)) errors.name = messages.validation.nameNoDigits;
  else if (!isName(name)) errors.name = messages.validation.nameLettersOnly;

  if (phone && (typeof phone !== "string" || !isPhone(phone)))
    errors.phone = messages.validation.phoneInvalid;

  return errors;
};

const validateAddress = ({ name, address, city, pin, phone }) => {
  const errors = {};

  if (typeof name !== "string" || name.trim().length < 3)
    errors.name = messages.validation.addressName;
  else if (/\d/.test(name)) errors.name = messages.validation.nameNoDigits;
  else if (!isName(name)) errors.name = messages.validation.nameLettersOnly;
  if (typeof address !== "string" || address.trim().length < 6)
    errors.address = messages.validation.addressFull;
  if (typeof city !== "string" || city.trim().length < 2)
    errors.city = messages.validation.cityRequired;
  if (!isPin(pin)) errors.pin = messages.validation.pinSixDigits;
  if (typeof phone !== "string" || !isPhone(phone))
    errors.phone = messages.validation.phoneInvalid;

  return errors;
};

const validateChangePassword = ({
  currentPassword,
  password,
  confirmPassword,
}) => {
  const errors = {};

  if (typeof currentPassword !== "string" || !currentPassword)
    errors.currentPassword = messages.validation.currentPasswordRequired;

  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;

  if (password !== confirmPassword)
    errors.confirmPassword = messages.validation.passwordMismatch;

  return errors;
};

const validateEmailChange = ({ email, currentPassword }) => {
  const errors = {};
  if (!isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (typeof currentPassword !== "string" || !currentPassword)
    errors.currentPassword = messages.validation.currentPasswordRequired;
  return errors;
};

const validateEmailChangeCode = ({ email, code, currentPassword }) => {
  const errors = {};
  if (!isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!isCode(code)) errors.code = messages.validation.codeSixDigits;
  if (typeof currentPassword !== "string" || !currentPassword)
    errors.currentPassword = messages.validation.currentPasswordRequired;
  return errors;
};

module.exports = {
  validateProfileUpdate,
  validateAddress,
  validateChangePassword,
  validateEmailChange,
  validateEmailChangeCode,
};
