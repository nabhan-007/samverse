export const rupees = (n) =>
  "₹" + Number(n || 0).toLocaleString("en-IN");
