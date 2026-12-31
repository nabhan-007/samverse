const mongoose = require("mongoose");

// One row per explicitly logged-out access token. The TTL index deletes it at
// the token's own expiry, so the collection never outgrows the 15-minute window.
const revokedTokenSchema = new mongoose.Schema(
  {
    jti: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RevokedToken", revokedTokenSchema);
