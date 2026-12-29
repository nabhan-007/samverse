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
      enum: ["local", "google", "facebook"],
      default: "local",
    },
    providerId: { type: String, default: null },
    linkedProviders: [
      {
        _id: false,
        provider: { type: String, enum: ["google", "facebook"], required: true },
        providerId: { type: String, required: true },
      },
    ],
    role: { type: String, enum: ["user", "admin"], default: "user" },
    isBlocked: { type: Boolean, default: false },
    avatar: { url: String, publicId: String },
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],
    emailVerified: { type: Boolean, default: false },
  },
  { timestamps: true },
);

module.exports = mongoose.model("User", userSchema);
