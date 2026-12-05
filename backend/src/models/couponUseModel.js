const mongoose = require("mongoose");

const couponUseSchema = new mongoose.Schema(
  {
    coupon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    orderRef: { type: String, required: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("CouponUse", couponUseSchema);
