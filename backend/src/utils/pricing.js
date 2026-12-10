// A product discount is a window, not a stored price. Every read computes the
// effective price so a sale can start and end without a write job.
const isLive = (discount, now = new Date()) => {
  if (!discount || !["percent", "flat"].includes(discount.type)) return false;
  if (!(Number(discount.value) > 0)) return false;
  if (discount.startsAt && new Date(discount.startsAt) > now) return false;
  if (discount.endsAt && new Date(discount.endsAt) <= now) return false;
  return true;
};

const effectivePrice = (price, discount, now = new Date()) => {
  const base = Number(price) || 0;
  if (!isLive(discount, now) || base <= 0) return base;
  const raw =
    discount.type === "percent"
      ? (base * Number(discount.value)) / 100
      : Number(discount.value);
  const off = Math.min(Math.round(raw), base - 1);
  return Math.max(base - off, 1);
};

const percentOff = (mrp, price) =>
  mrp > 0 && price < mrp ? Math.round(((mrp - price) / mrp) * 100) : 0;

module.exports = { isLive, effectivePrice, percentOff };
