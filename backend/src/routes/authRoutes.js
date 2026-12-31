const express = require("express");
const validate = require("../middlewares/validateMiddleware");
const {
  validateRegister,
  validateLogin,
  validateVerifyOtp,
  validateEmailOnly,
  validateNewPassword,
} = require("../validators/authValidator");
const {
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
} = require("../controllers/authController");
const oauth = require("../controllers/oauthController");
const {
  authLimiter,
  refreshIpLimiter,
  refreshLimiter,
} = require("../middlewares/rateLimitMiddleware");

const router = express.Router();

router.get("/referral/:code", authLimiter, referral);
router.post("/register", authLimiter, validate(validateRegister), register);
router.post("/verifyotp", authLimiter, validate(validateVerifyOtp), verifyOtp);
router.post("/resendotp", authLimiter, validate(validateEmailOnly), resendOtp);
router.post("/forgotpassword", authLimiter, validate(validateEmailOnly), forgotPassword);
router.post("/verify-reset-code", authLimiter, validate(validateVerifyOtp), verifyResetCode);
router.post("/newpassword", authLimiter, validate(validateNewPassword), newPassword);
router.post("/login", authLimiter, validate(validateLogin), login);
router.post("/refresh", refreshIpLimiter, refreshLimiter, refresh);
router.post("/logout", logout);

router.get("/google", authLimiter, oauth.start("google"));
router.get("/google/callback", authLimiter, oauth.callback("google"));
router.post("/oauth/exchange", authLimiter, oauth.exchange);

module.exports = router;
