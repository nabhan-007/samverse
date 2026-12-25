const mongoose = require("mongoose");
const messages = require("../constants/messages");

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      unique: true,
    },
    description: { type: String, default: "", trim: true },
    type: { type: String, enum: ["flat", "percent"], required: true },
    value: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: function (value) {
          return this.type !== "percent" || value <= 100;
        },
        message: messages.validation.percentMax,
      },
    },
    maxDiscount: { type: Number, default: null, min: 0 },
    minCartValue: { type: Number, default: 0, min: 0 },
    expiresAt: { type: Date, default: null },
    maxUses: { type: Number, default: null, min: 1 },
    maxUsesPerUser: { type: Number, default: null, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
    scope: {
      type: String,
      enum: ["all", "category", "product"],
      default: "all",
    },
    categoryIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Category" }],
    productIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],
    eligibleCities: { type: [String], default: [] },
    eligibleStates: { type: [String], default: [] },
    stackGroup: {
      type: String,
      enum: ["catalog", "payment", "category"],
      default: "catalog",
    },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Coupon", couponSchema);
