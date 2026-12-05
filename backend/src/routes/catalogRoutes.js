const express = require("express");
const catalogController = require("../controllers/catalogController");
const reviewController = require("../controllers/reviewController");

const router = express.Router();

router.get("/", catalogController.list);
router.get("/:id/reviews", reviewController.publicList);
router.get("/:id", catalogController.detail);

module.exports = router;
