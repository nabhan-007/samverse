const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    variant: { type: mongoose.Schema.Types.ObjectId, ref: "Variant", default: null },
    variantLabel: { type: String, default: "", trim: true },
    name: { type: String, required: true, trim: true },
    // Snapshotted for sales reports; older orders fall back via product lookup.
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
    brand: { type: String, trim: true, default: null },
    mrp: { type: Number, min: 0, default: 0 },
    // Selling price before sale/offer discount, snapshotted for sales reports.
    originalPrice: { type: Number, min: 0, default: null },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
    // Lifecycle per line (M18 Task 1.1): cancel/return move stock once, guarded
    // by stockRestored; decision 3 restocks only on admin return approval.
    status: {
      type: String,
      enum: ["active", "cancelled", "return_requested", "returned"],
      default: "active",
    },
    cancelReason: { type: String, default: "", trim: true },
    returnReason: { type: String, default: "", trim: true },
    returnRequestedAt: { type: Date, default: null },
    returnStatus: {
      type: String,
      enum: ["none", "requested", "approved", "rejected"],
      default: "none",
    },
    stockRestored: { type: Boolean, default: false },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    orderRef: { type: String, required: true, unique: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    items: { type: [orderItemSchema], default: [] },
    address: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "Address" },
      name: { type: String, trim: true },
      // Snapshot of the delivery details: the street line and phone are needed
      // on the invoice and by the courier, and the saved address may change.
      address: { type: String, trim: true },
      city: { type: String, trim: true },
      state: { type: String, trim: true },
      pin: { type: String, trim: true },
      phone: { type: String, trim: true },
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
    // Fulfilment ladder: placed -> shipped -> out_for_delivery -> delivered,
    // with cancelled and returned as terminal side states.
    status: {
      type: String,
      enum: ["placed", "shipped", "out_for_delivery", "delivered", "cancelled", "returned"],
      default: "placed",
    },
    paymentMethod: { type: String, enum: ["cod", "razorpay", "wallet"], default: "cod" },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },
    razorpayOrderId: { type: String, default: "", trim: true },
    razorpayPaymentId: { type: String, default: "", trim: true },
    paidAt: { type: Date, default: null },
    // Cumulative amount returned to the shopper's wallet for cancelled/returned lines.
    refundedAmount: { type: Number, default: 0, min: 0 },
    statusHistory: {
      type: [
        new mongoose.Schema(
          {
            status: { type: String, required: true },
            at: { type: Date, default: Date.now },
            by: {
              type: mongoose.Schema.Types.ObjectId,
              ref: "User",
              default: null,
            },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

// Both order lists filter and sort together; one compound index serves each.
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ createdAt: -1, status: 1 });
// Admin order list also sorts by total with a createdAt tiebreak (both ways).
orderSchema.index({ total: -1, createdAt: -1 });
orderSchema.index({ total: 1, createdAt: -1 });

module.exports = mongoose.model("Order", orderSchema);
