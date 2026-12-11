const authService = require("../services/authService");
const tokenService = require("../services/tokenService");

const register = async (req, res, next) => {
  try {
    const { name, email, phone, password } = req.body;
    const data = await authService.requestSignup({
      name,
      email,
      phone,
      password,
    });
    res
      .status(201)
      .json({ success: true, message: "OTP sent to your email", data });
  } catch (err) {
    next(err);
  }
};

const verifyOtp = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    const data = await authService.verifySignup({ email, code });
    res.json({ success: true, message: "Email verified", ...data });
  } catch (err) {
    next(err);
  }
};

const resendOtp = async (req, res, next) => {
  try {
    const data = await authService.resendSignup({ email: req.body.email });
    res.json({ success: true, message: "New code sent", data });
  } catch (err) {
    next(err);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    const data = await authService.requestReset({ email: req.body.email });
    res.json({ success: true, message: "Reset code sent to your email", data });
  } catch (err) {
    next(err);
  }
};

const newPassword = async (req, res, next) => {
  try {
    const { email, code, password } = req.body;
    const result = await authService.resetPassword({ email, code, password });
    res.json({ success: true, message: "Password updated", ...result });
  } catch (err) {
    next(err);
  }
};

const verifyResetCode = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    await authService.checkReset({ email, code });
    res.json({ success: true, message: "Code verified" });
  } catch (err) {
    next(err);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await authService.login({ email, password });
    res.json({ success: true, message: "Login success", ...result });
  } catch (err) {
    next(err);
  }
};

const refresh = async (req, res, next) => {
  try {
    const result = await tokenService.rotate(req.body?.refreshToken);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

const logout = async (req, res, next) => {
  try {
    await tokenService.revoke(req.body?.refreshToken);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  register,
  verifyOtp,
  resendOtp,
  forgotPassword,
  newPassword,
  verifyResetCode,
  login,
  refresh,
  logout,
};
