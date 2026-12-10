const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    variant: { type: mongoose.Schema.Types.ObjectId, ref: "Variant", default: null },
    variantLabel: { type: String, default: "", trim: true },
    name: { type: String, required: true, trim: true },
    mrp: { type: Number, min: 0, default: 0 },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    orderRef: { type: String, required: true, unique: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    items: { type: [orderItemSchema], default: [] },
    address: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "Address" },
      name: { type: String, trim: true },
      city: { type: String, trim: true },
      state: { type: String, trim: true },
      pin: { type: String, trim: true },
    },
    discounts: {
      type: [
        new mongoose.Schema(
          {
            code: { type: String, required: true, trim: true },
            discount: { type: Number, required: true, min: 0 },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    subtotal: { type: Number, required: true, min: 0 },
    totalDiscount: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Order", orderSchema);
