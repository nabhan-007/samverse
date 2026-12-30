// Share of the order total settled by some lines: proportional to line totals
// until every line is settled, then exactly the total. Shared so refunds and
// amountDue always agree.
const settledShare = (order, settled) => {
  if (!settled.length) return 0;
  if (settled.length === order.items.length) return order.total;
  if (!(order.subtotal > 0)) return 0;
  const settledTotal = settled.reduce((sum, item) => sum + item.lineTotal, 0);
  return Math.min(order.total, Math.round((order.total * settledTotal) / order.subtotal));
};

const activeSubtotal = (items) =>
  items.filter((line) => line.status !== "cancelled").reduce((sum, line) => sum + line.lineTotal, 0);

// Cancelled lines leave the amount due with their prorated share, so a flat
// coupon is not kept in full after a partial cancellation. Returns stay on the
// bill until delivered; refunds handle them separately.
const dueAfterDiscount = (order) => {
  const cancelled = order.items.filter((line) => line.status === "cancelled");
  return Math.max(order.total - settledShare(order, cancelled), 0);
};

module.exports = { settledShare, activeSubtotal, dueAfterDiscount };
