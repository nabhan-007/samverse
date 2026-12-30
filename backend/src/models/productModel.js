const mongoose = require("mongoose");
const messages = require("../constants/messages");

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
        message: messages.validation.priceAboveMrp,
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
    mergedInto: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
      index: true,
    },
    specs: {
      displaySize: Number,
      displayType: String,
      refreshRate: Number,
      resolution: String,
      batteryMah: Number,
      os: String,
      weightGrams: Number,
      network5g: Boolean,
      network4g: Boolean,
      wifi: String,
      bluetooth: String,
      nfc: Boolean,
      dualSim: Boolean,
      fingerprint: Boolean,
      chipset: String,
      ramGB: [Number],
      storageGB: [Number],
      cameraMP: [Number],
      waterResistance: String,
      specialFeatures: [String],
    },
    codEligible: { type: Boolean, default: true },
    discount: {
      type: { type: String, enum: ["percent", "flat"], default: null },
      value: { type: Number, default: 0, min: 0 },
      startsAt: { type: Date, default: null },
      endsAt: { type: Date, default: null },
    },
    homePlacement: {
      type: String,
      enum: ["none", "hero", "featured", "bestseller", "deal"],
      default: "none",
      index: true,
    },
    dealEndsAt: { type: Date, default: null },
    // Higher rank shows first inside a home section. 0 means never ranked.
    homeRank: { type: Number, default: 0 },
  },
  { timestamps: true },
);

productSchema.path("images").validate(
  (images) => images.length >= 3 && images.length <= 10,
  messages.validation.productImages,
);

// Catalog listing filters active/merged/category and sorts by newest; home
// sections filter status + placement and rank by homeRank/createdAt.
productSchema.index({ status: 1, mergedInto: 1, category: 1, createdAt: -1 });
productSchema.index({ status: 1, homePlacement: 1, homeRank: -1, createdAt: -1 });

module.exports = mongoose.model("Product", productSchema);
