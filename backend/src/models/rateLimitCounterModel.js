const mongoose = require("mongoose");

const rateLimitCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  totalHits: { type: Number, default: 0 },
  resetAt: { type: Date, required: true },
});

// Expired windows are useless; the TTL monitor deletes them so the collection
// stays one row per active key.
rateLimitCounterSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RateLimitCounter", rateLimitCounterSchema);
