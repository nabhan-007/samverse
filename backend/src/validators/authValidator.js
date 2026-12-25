const { isPhone } = require("../utils/phone");
const messages = require("../constants/messages");

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isCode = (v) => /^\d{6}$/.test(String(v));

const passwordError = (password) => {
  if (!password || password.length < 8)
    return messages.validation.passwordMin;
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password))
    return messages.validation.passwordMix;
  return "";
};

const validateRegister = ({
  name,
  email,
  phone,
  password,
  confirmPassword,
}) => {
  const errors = {};

  if (!name || name.trim().length < 3)
    errors.name = messages.validation.nameMin3;
  else if (/\d/.test(name)) errors.name = messages.validation.nameNoDigits;

  if (!email || !isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!phone || !isPhone(phone))
    errors.phone = messages.validation.phoneInvalid;

  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;

  if (password !== confirmPassword)
    errors.confirmPassword = messages.validation.passwordMismatch;

  return errors;
};

const validateLogin = ({ email, password }) => {
  const errors = {};
  if (!email || !isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!password) errors.password = messages.validation.passwordRequired;
  return errors;
};

const validateVerifyOtp = ({ email, code }) => {
  const errors = {};
  if (!email || !isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!isCode(code)) errors.code = messages.validation.codeSixDigits;
  return errors;
};

const validateEmailOnly = ({ email }) => {
  const errors = {};
  if (!email || !isEmail(email)) errors.email = messages.validation.emailInvalid;
  return errors;
};

const validateNewPassword = ({ email, code, password, confirmPassword }) => {
  const errors = {};
  if (!email || !isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!isCode(code)) errors.code = messages.validation.codeSixDigits;

  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;

  if (password !== confirmPassword)
    errors.confirmPassword = messages.validation.passwordMismatch;

  return errors;
};

module.exports = {
  validateRegister,
  validateLogin,
  validateVerifyOtp,
  validateEmailOnly,
  validateNewPassword,
};
