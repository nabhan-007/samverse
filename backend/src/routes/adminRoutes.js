const express = require("express");
const protect = require("../middlewares/authMiddleware");
const adminOnly = require("../middlewares/adminMiddleware");
const validate = require("../middlewares/validateMiddleware");
const { validateLogin } = require("../validators/authValidator");
const { validateProfileUpdate } = require("../validators/userValidator");
const { validateCategory } = require("../validators/categoryValidator");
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

const router = express.Router();

router.post("/auth/login", validate(validateLogin), login);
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

module.exports = router;
