// Checkout picks the address carried from the cart only when it still belongs
// to the shopper; otherwise it falls back to the default (or first) address.
export const pickAddressId = (addresses = [], requestedId) => {
  const list = addresses || [];
  if (requestedId && list.some((address) => address._id === requestedId)) return requestedId;
  const def = list.find((address) => address.isDefault);
  return def?._id || list[0]?._id || "";
};

// Drop codes the server refused and build the reason shown beside the coupon
// field, so a rejected code can never stay in state or reach checkout.
export const resolveQuoteCodes = (codes, result) => {
  const rejected = result?.rejected || [];
  const refused = new Set(rejected.map((row) => row.code));
  const kept = codes.filter((code) => !refused.has(code));
  const reason = rejected.map((row) => `${row.code}: ${row.reason}`).join(" · ");
  return { kept, rejected, reason };
};

// A quote is only valid for the exact codes and address it was calculated for.
export const quoteMatches = (quote, codes, addressId) =>
  Boolean(quote) &&
  quote.addressId === addressId &&
  Array.isArray(quote.codes) &&
  quote.codes.join(",") === codes.join(",");
