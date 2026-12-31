const R2_KEYS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
  "R2_PUBLIC_URL",
];

// Production defaults to R2 so a deploy can never silently store uploads on
// an ephemeral disk. Local disk is allowed only when asked for explicitly.
const resolveStorage = (env = process.env) => {
  const raw = String(env.STORAGE_DRIVER || "").trim().toLowerCase();
  if (raw && raw !== "r2" && raw !== "local") {
    return { driver: null, invalid: raw, missing: [] };
  }
  const missing = R2_KEYS.filter((key) => !String(env[key] ?? "").trim());
  if (raw === "local") return { driver: "local", invalid: "", missing: [] };
  if (raw === "r2" || env.NODE_ENV === "production") {
    return { driver: missing.length ? null : "r2", invalid: "", missing };
  }
  return { driver: missing.length ? "local" : "r2", invalid: "", missing: [] };
};

module.exports = { R2_KEYS, resolveStorage };
