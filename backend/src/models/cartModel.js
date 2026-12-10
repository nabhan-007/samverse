const mongoose = require("mongoose");

const cartSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
      sparse: true,
      unique: true,
    },
    sessionId: {
      type: String,
      index: true,
      sparse: true,
      unique: true,
    },
    items: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
        variant: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Variant",
          default: null,
        },
        quantity: { type: Number, min: 1, default: 1 },
      },
    ],
    couponCodes: { type: [String], default: [] },
    addressId: { type: mongoose.Schema.Types.ObjectId, ref: "Address", default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Cart", cartSchema);
