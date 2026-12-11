const mongoose = require("mongoose");

// One document holds the home page section sizes, so an admin can change them
// without editing a product. Hero and Deal are one slot each by design.
const homeConfigSchema = new mongoose.Schema(
  {
    key: { type: String, default: "home", unique: true },
    featured: { type: Number, default: 4, min: 1, max: 12 },
    bestseller: { type: Number, default: 4, min: 1, max: 12 },
  },
  { timestamps: true },
);

module.exports = mongoose.model("HomeConfig", homeConfigSchema);
