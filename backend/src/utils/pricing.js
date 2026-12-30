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

// Product sale discount, product offers and category offers all compete; the
// one that lands the lowest price wins (a tie keeps the earlier candidate).
const bestOffer = (price, discounts = [], now = new Date()) => {
  const base = Number(price) || 0;
  let best = { price: base, discount: null };
  if (base <= 0) return best;
  const list = discounts == null ? [] : Array.isArray(discounts) ? discounts : [discounts];
  for (const discount of list) {
    if (!isLive(discount, now)) continue;
    const next = effectivePrice(base, discount, now);
    if (next < best.price) best = { price: next, discount };
  }
  return best;
};

const percentOff = (mrp, price) =>
  mrp > 0 && price < mrp ? Math.round(((mrp - price) / mrp) * 100) : 0;

module.exports = { isLive, effectivePrice, bestOffer, percentOff };
