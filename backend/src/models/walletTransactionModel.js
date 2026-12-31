const mongoose = require("mongoose");

// Append-only wallet ledger. Every balance change writes one row with the
// resulting balance inside the same transaction as the order change.
const walletTransactionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: ["credit", "debit"], required: true },
    amount: { type: Number, required: true, min: 1 },
    // Negative = referral clawback debt offset by future credits.
    balanceAfter: { type: Number, required: true },
    reason: {
      type: String,
      enum: [
        "order_payment",
        "order_cancel_refund",
        "order_return_refund",
        "referral_reward",
        "referral_clawback",
      ],
      required: true,
    },
    orderRef: { type: String, default: "", trim: true, index: true },
    note: { type: String, default: "", trim: true },
    // Idempotency guard: a retried transaction cannot post the same entry twice.
    key: { type: String, required: true, unique: true },
  },
  { timestamps: true },
);

walletTransactionSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
