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

module.exports = { isEmail, isCode, isName, passwordError };
