const authService = require("../services/authService");
const offerService = require("../services/offerService");
const tokenService = require("../services/tokenService");
const cookies = require("../utils/authCookies");
const { CREATED } = require("../constants/httpStatus");
const messages = require("../constants/messages");

// The raw refresh token goes into an httpOnly cookie and never into the JSON
// body, so page scripts cannot read it.
const sendSession = (res, message, result) => {
  const { refreshToken, remember = true, ...data } = result;
  cookies.setRefresh(res, "user", refreshToken, remember);
  res.json({ success: true, message, ...data });
};

const register = async (req, res, next) => {
  try {
    const { name, email, phone, password, referral } = req.body;
    const data = await authService.requestSignup({
      name,
      email,
      phone,
      password,
      referral,
    });
    res
      .status(CREATED)
      .json({ success: true, message: messages.auth.otpSent, data });
  } catch (err) {
    next(err);
  }
};

const verifyOtp = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    const data = await authService.verifySignup({ email, code });
    sendSession(res, messages.auth.emailVerified, data);
  } catch (err) {
    next(err);
  }
};

const referral = async (req, res, next) => {
  try {
    const data = await offerService.resolveReferral(req.params.code);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const resendOtp = async (req, res, next) => {
  try {
    const data = await authService.resendSignup({ email: req.body.email });
    res.json({ success: true, message: messages.auth.newCodeSent, data });
  } catch (err) {
    next(err);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    const data = await authService.requestReset({ email: req.body.email });
    res.json({ success: true, message: messages.auth.resetCodeSent, data });
  } catch (err) {
    next(err);
  }
};

const newPassword = async (req, res, next) => {
  try {
    const { email, code, password } = req.body;
    const result = await authService.resetPassword({ email, code, password });
    sendSession(res, messages.auth.passwordUpdated, result);
  } catch (err) {
    next(err);
  }
};

const verifyResetCode = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    await authService.checkReset({ email, code });
    res.json({ success: true, message: messages.auth.codeVerified });
  } catch (err) {
    next(err);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const remember = req.body.remember !== false;
    const result = await authService.login({ email, password, remember });
    sendSession(res, messages.auth.loginSuccess, result);
  } catch (err) {
    next(err);
  }
};

const refresh = async (req, res, next) => {
  const scope = cookies.scopeOf(req.body);
  try {
    const result = await tokenService.rotate(
      cookies.readRefresh(req, scope),
    );
    cookies.setRefresh(res, scope, result.refreshToken, result.remember);
    res.json({ success: true, token: result.token });
  } catch (err) {
    // The cookie is dead either way; clearing it stops the browser resending it.
    cookies.clearRefresh(res, scope);
    next(err);
  }
};

const logout = async (req, res, next) => {
  const scope = cookies.scopeOf(req.body);
  const header = req.headers.authorization || "";
  const accessToken = header.startsWith("Bearer ") ? header.slice(7) : null;
  try {
    await Promise.all([
      tokenService.revoke(cookies.readRefresh(req, scope)),
      tokenService.revokeAccess(accessToken),
    ]);
    cookies.clearRefresh(res, scope);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  register,
  referral,
  verifyOtp,
  resendOtp,
  forgotPassword,
  newPassword,
  verifyResetCode,
  login,
  refresh,
  logout,
};
