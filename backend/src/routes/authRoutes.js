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
const { authLimiter } = require("../middlewares/rateLimitMiddleware");

const router = express.Router();

router.post("/register", authLimiter, validate(validateRegister), register);
router.post("/verifyotp", authLimiter, validate(validateVerifyOtp), verifyOtp);
router.post("/resendotp", authLimiter, validate(validateEmailOnly), resendOtp);
router.post("/forgotpassword", authLimiter, validate(validateEmailOnly), forgotPassword);
router.post("/verify-reset-code", authLimiter, validate(validateVerifyOtp), verifyResetCode);
router.post("/newpassword", authLimiter, validate(validateNewPassword), newPassword);
router.post("/login", authLimiter, validate(validateLogin), login);
router.post("/refresh", authLimiter, refresh);
router.post("/logout", logout);

router.get("/google", authLimiter, oauth.start("google"));
router.get("/google/callback", authLimiter, oauth.callback("google"));
router.get("/facebook", authLimiter, oauth.start("facebook"));
router.get("/facebook/callback", authLimiter, oauth.callback("facebook"));
router.post("/oauth/exchange", authLimiter, oauth.exchange);

module.exports = router;
