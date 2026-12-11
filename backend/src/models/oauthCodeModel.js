const mongoose = require("mongoose");

// The provider redirect can end up in history and logs, so it carries this
// one-time code instead of a token. Two minutes is enough for the browser to
// reach /auth/callback.
const oauthCodeSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

oauthCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("OauthCode", oauthCodeSchema);
