const mongoose = require("mongoose");
const messages = require("../constants/messages");

const variantSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    attributes: {
      storage: { type: String, default: "", trim: true },
      colour: { type: String, default: "", trim: true },
      colourHex: { type: String, default: "", trim: true },
    },
    mrp: { type: Number, required: true, min: 0 },
    price: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: function (value) {
          return value <= this.mrp;
        },
        message: messages.validation.priceAboveMrp,
      },
    },
    stock: { type: Number, required: true, min: 0, default: 0 },
    images: [
      {
        url: { type: String, required: true },
        publicId: { type: String, required: true },
      },
    ],
    isDefault: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["active", "unlisted"],
      default: "active",
      index: true,
    },
  },
  { timestamps: true },
);

// Variant attach/lookup loads active variants for a set of products.
variantSchema.index({ product: 1, status: 1 });

module.exports = mongoose.model("Variant", variantSchema);
