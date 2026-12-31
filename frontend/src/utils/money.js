export const rupees = (n) => {
  const value = Number(n || 0);
  return `${value < 0 ? "-" : ""}₹${Math.abs(value).toLocaleString("en-IN")}`;
};
