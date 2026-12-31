const express = require("express");
const protect = require("../middlewares/authMiddleware");
const adminOnly = require("../middlewares/adminMiddleware");
const validate = require("../middlewares/validateMiddleware");
const { validateLogin } = require("../validators/authValidator");
const { validateProfileUpdate } = require("../validators/userValidator");
const { validateCategory } = require("../validators/categoryValidator");
const { validateProduct } = require("../validators/productValidator");
const { imageUpload } = require("../middlewares/uploadMiddleware");
const {
  login,
  listUsers,
  getUser,
  updateUser,
  blockUser,
  unblockUser,
  deleteUser,
} = require("../controllers/adminController");
const categoryController = require("../controllers/categoryController");
const productController = require("../controllers/productController");
const homeController = require("../controllers/homeController");
const reviewController = require("../controllers/reviewController");
const couponController = require("../controllers/couponController");
const offerController = require("../controllers/offerController");
const orderController = require("../controllers/orderController");
const reportController = require("../controllers/reportController");
const { validateCoupon } = require("../validators/couponValidator");
const {
  adminLoginIpLimiter,
  adminLoginLimiter,
  generalLimiter,
} = require("../middlewares/rateLimitMiddleware");

const router = express.Router();

router.post(
  "/auth/login",
  adminLoginIpLimiter,
  adminLoginLimiter,
  validate(validateLogin),
  login,
);
router.use(generalLimiter);
router.get("/users", protect, adminOnly, listUsers);
router.get("/users/:id", protect, adminOnly, getUser);
router.patch(
  "/users/:id",
  protect,
  adminOnly,
  validate(validateProfileUpdate),
  updateUser,
);
router.patch("/users/:id/block", protect, adminOnly, blockUser);
router.patch("/users/:id/unblock", protect, adminOnly, unblockUser);
router.delete("/users/:id", protect, adminOnly, deleteUser);

router.get("/categories", protect, adminOnly, categoryController.list);
router.post(
  "/categories",
  protect,
  adminOnly,
  validate(validateCategory),
  categoryController.create,
);
router.patch(
  "/categories/:id",
  protect,
  adminOnly,
  validate(validateCategory),
  categoryController.update,
);
router.delete("/categories/:id", protect, adminOnly, categoryController.remove);
router.patch(
  "/categories/:id/restore",
  protect,
  adminOnly,
  categoryController.restore,
);
router.patch(
  "/categories/:id/status",
  protect,
  adminOnly,
  categoryController.setStatus,
);

router.get("/home", protect, adminOnly, homeController.get);
router.put("/home", protect, adminOnly, homeController.save);

router.get("/products", protect, adminOnly, productController.list);router.get("/products/:id", protect, adminOnly, productController.get);
router.post(
  "/products",
  protect,
  adminOnly,
  imageUpload.array("images", 10),
  validate(validateProduct),
  productController.create,
);
router.patch(
  "/products/:id",
  protect,
  adminOnly,
  imageUpload.array("images", 10),
  validate(validateProduct),
  productController.update,
);
router.patch("/products/:id/status", protect, adminOnly, productController.setStatus);
router.patch("/products/:id/stock", protect, adminOnly, productController.setStock);
router.patch("/products/:id/variants", protect, adminOnly, productController.variants);
router.post(
  "/products/:id/variants/:variantId/images",
  protect,
  adminOnly,
  imageUpload.array("images", 3),
  productController.variantImages,
);
router.delete(
  "/products/:id/variants/:variantId/images",
  protect,
  adminOnly,
  productController.removeVariantImage,
);
router.patch(
  "/products/:id/variants/:variantId/stock",
  protect,
  adminOnly,
  productController.setVariantStock,
);
router.delete("/products/:id", protect, adminOnly, productController.remove);
router.patch(
  "/products/:id/restore",
  protect,
  adminOnly,
  productController.restore,
);

router.get("/reviews", protect, adminOnly, reviewController.adminList);
router.patch("/reviews/:id/approve", protect, adminOnly, reviewController.approve);
router.patch("/reviews/:id/reject", protect, adminOnly, reviewController.reject);

router.get("/coupons", protect, adminOnly, couponController.adminList);
router.post(
  "/coupons",
  protect,
  adminOnly,
  validate(validateCoupon),
  couponController.create,
);
router.patch(
  "/coupons/:id",
  protect,
  adminOnly,
  validate(validateCoupon),
  couponController.update,
);
router.patch("/coupons/:id/toggle", protect, adminOnly, couponController.toggle);
router.delete("/coupons/:id", protect, adminOnly, couponController.remove);

router.get("/offers", protect, adminOnly, offerController.list);
router.post("/offers", protect, adminOnly, offerController.create);
router.patch("/offers/:id", protect, adminOnly, offerController.update);
router.patch("/offers/:id/toggle", protect, adminOnly, offerController.toggle);
router.delete("/offers/:id", protect, adminOnly, offerController.remove);

router.post("/orders/:orderRef/return", protect, adminOnly, orderController.review);
router.get("/orders", protect, adminOnly, orderController.adminList);
router.get("/orders/:orderRef", protect, adminOnly, orderController.adminByRef);
router.patch("/orders/:orderRef/status", protect, adminOnly, orderController.adminStatus);

router.get("/reports/dashboard", protect, adminOnly, reportController.dashboard);
router.get("/reports/sales", protect, adminOnly, reportController.sales);
router.get("/reports/sales/export", protect, adminOnly, reportController.salesExport);
router.get("/reports/ledger/export", protect, adminOnly, reportController.ledgerExport);

module.exports = router;
