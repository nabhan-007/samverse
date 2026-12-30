export const ORDER_STATUS = {
  placed: { label: "Placed", cls: "bg-blue-50 text-blue-700", dot: "bg-blue-500" },
  packed: { label: "Packed", cls: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  shipped: { label: "Shipped", cls: "bg-indigo-50 text-indigo-700", dot: "bg-indigo-500" },
  delivered: { label: "Delivered", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  cancelled: { label: "Cancelled", cls: "bg-red-50 text-red-600", dot: "bg-red-500" },
  returned: { label: "Returned", cls: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
};

export const statusMeta = (status) => ORDER_STATUS[status] || ORDER_STATUS.placed;

// A return closes the order, but it only happens after delivery. Both the admin
// and the shopper see the return layered on the delivered state, never replacing it.
export const displayStatus = (order) =>
  order?.status === "returned"
    ? { ...ORDER_STATUS.returned, label: "Delivered · Returned" }
    : statusMeta(order?.status);

// The order list agrees with the detail page and API: only placed or packed
// orders can be cancelled; delivered orders lead to returns.
export const orderNextAction = (order) => {
  if (order.status === "delivered") {
    return (order.items || []).some((item) => item.status === "active")
      ? { label: "Return item", to: `/orders/${order.orderRef}` }
      : { label: "View return", to: `/orders/${order.orderRef}` };
  }
  if (["placed", "packed"].includes(order.status)) {
    return { label: "Cancel order", to: `/orders/${order.orderRef}` };
  }
  return null;
};
