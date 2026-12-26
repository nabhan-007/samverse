const { isPhone } = require("../utils/phone");
const messages = require("../constants/messages");

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isPin = (v) => /^\d{6}$/.test(String(v));
const isCode = (v) => /^\d{6}$/.test(String(v));

const passwordError = (password) => {
  if (!password || password.length < 8)
    return messages.validation.passwordMin;
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password))
    return messages.validation.passwordMix;
  return "";
};

const validateProfileUpdate = ({ name, phone }) => {
  const errors = {};

  if (!name || name.trim().length < 3)
    errors.name = messages.validation.nameMin3;
  else if (/\d/.test(name)) errors.name = messages.validation.nameNoDigits;

  if (phone && !isPhone(phone))
    errors.phone = messages.validation.phoneInvalid;

  return errors;
};

const validateAddress = ({ name, address, city, pin, phone }) => {
  const errors = {};

  if (!name || name.trim().length < 3) errors.name = messages.validation.addressName;
  if (!address || address.trim().length < 6)
    errors.address = messages.validation.addressFull;
  if (!city || city.trim().length < 2) errors.city = messages.validation.cityRequired;
  if (!isPin(pin)) errors.pin = messages.validation.pinSixDigits;
  if (!isPhone(phone)) errors.phone = messages.validation.phoneInvalid;

  return errors;
};

const validateChangePassword = ({
  currentPassword,
  password,
  confirmPassword,
}) => {
  const errors = {};

  if (!currentPassword) errors.currentPassword = messages.validation.currentPasswordRequired;

  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;

  if (password !== confirmPassword)
    errors.confirmPassword = messages.validation.passwordMismatch;

  return errors;
};

const validateEmailChange = ({ email, currentPassword }) => {
  const errors = {};
  if (!email || !isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!currentPassword)
    errors.currentPassword = messages.validation.currentPasswordRequired;
  return errors;
};

const validateEmailChangeCode = ({ email, code, currentPassword }) => {
  const errors = {};
  if (!email || !isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!isCode(code)) errors.code = messages.validation.codeSixDigits;
  if (!currentPassword)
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
