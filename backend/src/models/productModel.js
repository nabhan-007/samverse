const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    description: { type: String, default: "", trim: true },
    brand: { type: String, default: "", trim: true },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
      index: true,
    },
    images: [
      {
        url: { type: String, required: true },
        publicId: { type: String, required: true },
      },
    ],
    mrp: { type: Number, required: true, min: 0 },
    price: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: function (value) {
          return value <= this.mrp;
        },
        message: "Selling price cannot be greater than MRP",
      },
    },
    stock: { type: Number, required: true, min: 0, default: 0 },
    highlights: { type: [String], default: [] },
    rating: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0, min: 0 },
    },
    status: {
      type: String,
      enum: ["active", "unlisted", "deleted"],
      default: "active",
      index: true,
    },
  },
  { timestamps: true },
);

productSchema.path("images").validate(
  (images) => images.length >= 3 && images.length <= 10,
  "A product needs between 3 and 10 images",
);

module.exports = mongoose.model("Product", productSchema);
