const mongoose = require("mongoose");

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    isSystem: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["active", "unlisted", "deleted"],
      default: "active",
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Category", categorySchema);
