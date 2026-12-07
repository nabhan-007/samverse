const express = require("express");
const guestCartController = require("../controllers/guestCartController");

const router = express.Router();

router.get("/", guestCartController.getCart);
router.post("/:id", guestCartController.addToCart);
router.patch("/:id", guestCartController.setQuantity);
router.delete("/:id", guestCartController.removeFromCart);

module.exports = router;
