const { isPhone } = require("../utils/phone");
const messages = require("../constants/messages");

const isEmail = (v) =>
  typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isCode = (v) => typeof v === "string" && /^\d{6}$/.test(v);
const isName = (v) => typeof v === "string" && /^[\p{L} ]+$/u.test(v.trim());

const passwordError = (password) => {
  if (typeof password !== "string" || password.length < 8)
    return messages.validation.passwordMin;
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password))
    return messages.validation.passwordMix;
  return "";
};

const REFERRAL_INPUT = /^[A-Za-z0-9-]{4,64}$/;

const validateRegister = ({
  name,
  email,
  phone,
  password,
  confirmPassword,
  referral,
}) => {
  const errors = {};

  if (referral !== undefined && referral !== null && referral !== "") {
    if (typeof referral !== "string" || !REFERRAL_INPUT.test(referral.trim()))
      errors.referral = messages.offer.codeInvalid;
  }

  if (typeof name !== "string" || name.trim().length < 3)
    errors.name = messages.validation.nameMin3;
  else if (/\d/.test(name)) errors.name = messages.validation.nameNoDigits;
  else if (!isName(name)) errors.name = messages.validation.nameLettersOnly;

  if (!isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (typeof phone !== "string" || !isPhone(phone))
    errors.phone = messages.validation.phoneInvalid;

  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;

  if (password !== confirmPassword)
    errors.confirmPassword = messages.validation.passwordMismatch;

  return errors;
};

const validateLogin = ({ email, password }) => {
  const errors = {};
  if (!isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (typeof password !== "string" || !password)
    errors.password = messages.validation.passwordRequired;
  return errors;
};

const validateVerifyOtp = ({ email, code }) => {
  const errors = {};
  if (!isEmail(email)) errors.email = messages.validation.emailInvalid;
  if (!isCode(code)) errors.code = messages.validation.codeSixDigits;
  return errors;
};

const validateEmailOnly = ({ email }) => {
  const errors = {};
  if (!isEmail(email)) errors.email = messages.validation.emailInvalid;
  return errors;
};

const validateNewPassword = ({ email, code, password, confirmPassword }) => {
  const errors = {};
  if (!isEmail(email)) errors.email = messages.validation.emailInvalid;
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
