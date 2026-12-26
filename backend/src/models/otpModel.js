const mongoose = require("mongoose");

const otpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: {
      type: String,
      enum: ["signup", "reset", "email-change"],
      default: "signup",
    },
    // Only the SHA-256 hash is ever stored; the raw code lives in the mail.
    codeHash: { type: String, required: true },
    payload: { type: Object, default: {} },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

otpSchema.index({ email: 1, purpose: 1 }, { unique: true });
// Expired codes are useless; the TTL monitor deletes them so the collection
// stays one row per email and purpose.
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("Otp", otpSchema);
