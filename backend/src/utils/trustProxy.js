// Trusting a proxy lets a caller change its own limiter key through
// X-Forwarded-For, so only an explicit jump count or "true" turns it on.
const parseTrustProxy = (value) => {
  if (value === undefined || value === null) return false;
  const raw = String(value).trim();
  if (!raw || raw.toLowerCase() === "false") return false;
  if (raw.toLowerCase() === "true") return true;
  const hops = Number(raw);
  return Number.isInteger(hops) && hops > 0 ? hops : false;
};

module.exports = { parseTrustProxy };
