const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: String, default: null, trim: true },
    passwordHash: { type: String, required: true },
    provider: {
      type: String,
      enum: ["local", "google"],
      default: "local",
    },
    providerId: { type: String, default: null },
    linkedProviders: [
      {
        _id: false,
        provider: { type: String, enum: ["google"], required: true },
        providerId: { type: String, required: true },
      },
    ],
    role: { type: String, enum: ["user", "admin"], default: "user" },
    // Bumped on password change/reset so every access token issued before it
    // fails the middleware's tv check immediately.
    tokenVersion: { type: Number, default: 0 },
    isBlocked: { type: Boolean, default: false },
    avatar: { url: String, publicId: String },
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],
    // Rupees, integer. Only walletService may change it (always with a ledger row).
    // Negative = referral clawback debt offset by future credits.
    walletBalance: { type: Number, default: 0 },
    referralOffer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Offer",
      default: null,
    },
    referralCode: { type: String, default: "", trim: true, uppercase: true },
    emailVerified: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Admin shopper list filters role and sorts newest.
userSchema.index({ role: 1, createdAt: -1 });

module.exports = mongoose.model("User", userSchema);
