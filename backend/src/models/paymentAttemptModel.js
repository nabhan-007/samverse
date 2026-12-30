const mongoose = require("mongoose");

// One order payment try at the gateway. The order itself is only written once
// the payment is confirmed, so a failed or abandoned checkout leaves the cart
// and stock untouched.
const paymentAttemptSchema = new mongoose.Schema(
  {
    attemptRef: { type: String, required: true, unique: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, enum: ["razorpay"], default: "razorpay" },
    mode: { type: String, enum: ["test", "live", "simulator"], required: true },
    razorpayOrderId: { type: String, required: true, unique: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, default: "INR" },
    addressId: { type: mongoose.Schema.Types.ObjectId, ref: "Address", required: true },
    codes: { type: [String], default: [] },
    orderRef: { type: String, required: true, unique: true },
    customer: {
      name: { type: String, default: "", trim: true },
      email: { type: String, default: "", trim: true },
      phone: { type: String, default: "", trim: true },
    },
    status: {
      type: String,
      enum: ["created", "processing", "paid", "paid_unplaced", "failed", "expired"],
      default: "created",
      index: true,
    },
    razorpayPaymentId: { type: String, default: "" },
    failureReason: { type: String, default: "", trim: true },
    processingAt: { type: Date, default: null },
    // Set once the gateway proof (or simulator success) was verified, so a
    // retry after a transient placement failure needs no second proof.
    signatureVerifiedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// One gateway payment can back at most one attempt.
paymentAttemptSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $gt: "" } } },
);

module.exports = mongoose.model("PaymentAttempt", paymentAttemptSchema);
