// Trusting a proxy lets a caller change its own limiter key through
// X-Forwarded-For, so only an explicit hop count turns it on. Empty or 0
// means the API is reached directly; anything else is invalid.
const parseTrustProxy = (value) => {
  if (value === undefined || value === null) return { hops: false, invalid: "" };
  const raw = String(value).trim();
  if (!raw || raw === "0") return { hops: false, invalid: "" };
  const hops = Number(raw);
  if (/^[1-9]\d*$/.test(raw) && Number.isSafeInteger(hops)) {
    return { hops, invalid: "" };
  }
  return { hops: false, invalid: raw };
};

module.exports = { parseTrustProxy };
