const mongoose = require("mongoose");

// Admin-configured offers. Product and category offers discount the selling
// price at read time; referral offers pay a flat wallet reward on signup.
const offerSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: "", trim: true, maxlength: 240 },
    scope: {
      type: String,
      enum: ["product", "category", "referral"],
      required: true,
      index: true,
    },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", default: null, index: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null, index: true },
    type: { type: String, enum: ["percent", "flat"], default: "percent" },
    value: { type: Number, required: true, min: 1 },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true, index: true },
    // Referral credentials are stored only on referral offers; sparse unique
    // indexes ignore the other documents because the paths are unset there.
    code: { type: String, trim: true, uppercase: true, unique: true, sparse: true },
    token: { type: String, trim: true, unique: true, sparse: true },
    maxUses: { type: Number, default: null, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

// Admin offer list filters by scope and sorts newest.
offerSchema.index({ scope: 1, createdAt: -1 });

module.exports = mongoose.model("Offer", offerSchema);
