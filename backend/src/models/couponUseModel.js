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

// One use row per coupon per user per order; a retried checkout cannot double-count.
couponUseSchema.index({ coupon: 1, user: 1, orderRef: 1 }, { unique: true });

module.exports = mongoose.model("CouponUse", couponUseSchema);
