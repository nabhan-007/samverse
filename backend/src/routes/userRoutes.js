const express = require("express");
const protect = require("../middlewares/authMiddleware");
const validate = require("../middlewares/validateMiddleware");
const { imageUpload } = require("../middlewares/uploadMiddleware");
const {
  authLimiter,
  moneyLimiter,
  pinLimiter,
} = require("../middlewares/rateLimitMiddleware");
const {
  validateProfileUpdate,
  validateAddress,
  validateChangePassword,
  validateEmailChange,
  validateEmailChangeCode,
} = require("../validators/userValidator");
const cartController = require("../controllers/cartController");
const reviewController = require("../controllers/reviewController");
const { validateReview } = require("../validators/reviewValidator");
const couponController = require("../controllers/couponController");
const orderController = require("../controllers/orderController");
const paymentController = require("../controllers/paymentController");
const {
  getProfile,
  updateProfile,
  updateAvatar,
  changePassword,
  requestEmailChange,
  confirmEmailChange,
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  lookupPin,
} = require("../controllers/userController");

const router = express.Router();

router.use(protect);

router.get("/profile", getProfile);
router.put("/profile", validate(validateProfileUpdate), updateProfile);
router.post("/profile/avatar", imageUpload.single("avatar"), updateAvatar);

router.put(
  "/change-password",
  authLimiter,
  validate(validateChangePassword),
  changePassword,
);

router.post(
  "/email-change",
  authLimiter,
  validate(validateEmailChange),
  requestEmailChange,
);
router.post(
  "/email-change/verify",
  authLimiter,
  validate(validateEmailChangeCode),
  confirmEmailChange,
);

router.get("/pincode/:pin", pinLimiter, lookupPin);

router.get("/cart", cartController.getCart);
router.post("/cart/merge", cartController.mergeGuestCart);
router.post("/cart/:id", cartController.addToCart);
router.patch("/cart/:id", cartController.setQuantity);
router.delete("/cart/:id", cartController.removeFromCart);

const reviewImages = (req, res, next) =>
  req.is("multipart/form-data") ? imageUpload.array("images", 3)(req, res, next) : next();

router.post(
  "/reviews/:id",
  reviewImages,
  validate(validateReview),
  reviewController.create,
);
router.post("/reviews/:reviewId/helpful", reviewController.helpful);

router.post("/coupons/quote", moneyLimiter, couponController.quote);
router.post("/coupons/applicable", moneyLimiter, couponController.applicable);
router.post("/checkout", moneyLimiter, couponController.checkout);
router.post("/payments/razorpay/order", moneyLimiter, paymentController.createOrder);
router.post("/payments/razorpay/verify", paymentController.verify);
router.post("/payments/razorpay/cancel", paymentController.cancel);
router.get("/payments/razorpay/attempts/:attemptRef", paymentController.attempt);
router.get("/wallet", paymentController.wallet);
router.post("/payments/wallet/pay", moneyLimiter, paymentController.walletPay);
router.get("/orders", orderController.list);
router.get("/orders/:orderRef", orderController.byRef);
router.post("/orders/:orderRef/cancel", orderController.cancel);
router.post("/orders/:orderRef/return", orderController.requestReturn);
router.get("/orders/:orderRef/invoice", orderController.invoice);

router.get("/wishlist", cartController.getWishlist);
router.post("/wishlist/:id", cartController.toggleWishlist);
router.delete("/wishlist/:id", cartController.removeFromWishlist);

router.get("/addresses", listAddresses);
router.post("/addresses", validate(validateAddress), createAddress);
router.put("/addresses/:id", validate(validateAddress), updateAddress);
router.delete("/addresses/:id", deleteAddress);

module.exports = router;
