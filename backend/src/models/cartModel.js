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
  { timestamps: true, optimisticConcurrency: true },
);

// Guest carts expire 7 days after the last write. Mongo's TTL monitor ignores
// null, so signed-in carts (expiresAt null) are never removed.
cartSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("Cart", cartSchema);
