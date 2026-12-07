const express = require("express");
const catalogController = require("../controllers/catalogController");
const reviewController = require("../controllers/reviewController");
const couponController = require("../controllers/couponController");

const router = express.Router();

router.get("/", catalogController.list);
router.get("/home", catalogController.home);
router.get("/coupons", couponController.live);
router.get("/:id/reviews", reviewController.publicList);
router.get("/:id", catalogController.detail);

module.exports = router;
