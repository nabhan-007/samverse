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

const router = express.Router();

router.post("/register", validate(validateRegister), register);
router.post("/verifyotp", validate(validateVerifyOtp), verifyOtp);
router.post("/resendotp", validate(validateEmailOnly), resendOtp);
router.post("/forgotpassword", validate(validateEmailOnly), forgotPassword);
router.post("/verify-reset-code", validate(validateVerifyOtp), verifyResetCode);
router.post("/newpassword", validate(validateNewPassword), newPassword);
router.post("/login", validate(validateLogin), login);
router.post("/refresh", refresh);
router.post("/logout", logout);

router.get("/google", oauth.start("google"));
router.get("/google/callback", oauth.callback("google"));
router.get("/facebook", oauth.start("facebook"));
router.get("/facebook/callback", oauth.callback("facebook"));
router.post("/oauth/exchange", oauth.exchange);

module.exports = router;
