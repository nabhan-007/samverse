const mongoose = require("mongoose");

// A referral reward is promised at checkout but only paid out after the order
// is delivered and the return window has passed without an open return.
const referralRewardSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: "Offer", default: null },
    orderRef: { type: String, required: true, trim: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    title: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["pending", "released", "cancelled"],
      default: "pending",
    },
    releaseAt: { type: Date, default: null },
    releasedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One live reward per user: pending and released rows share the unique slot,
// while cancelled rows stay as history.
referralRewardSchema.index(
  { user: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["pending", "released"] } } },
);
// The hourly sweep and lazy release look for due pending rows.
referralRewardSchema.index({ status: 1, releaseAt: 1 });

module.exports = mongoose.model("ReferralReward", referralRewardSchema);
