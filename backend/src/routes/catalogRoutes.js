const express = require("express");
const catalogController = require("../controllers/catalogController");

const router = express.Router();

router.get("/", catalogController.list);
router.get("/:id", catalogController.detail);

module.exports = router;
