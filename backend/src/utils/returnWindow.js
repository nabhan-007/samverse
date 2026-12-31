const DEFAULT_RETURN_WINDOW_DAYS = 7;

// Returns { days, invalid }. Empty means the 7 day default; anything that is
// not a whole number of days >= 0 is invalid so boot can fail fast.
const parseReturnWindowDays = (env = process.env) => {
  const raw = env.RETURN_WINDOW_DAYS;
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return { days: DEFAULT_RETURN_WINDOW_DAYS, invalid: "" };
  }
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return { days: null, invalid: text };
  const days = Number(text);
  if (!Number.isSafeInteger(days)) return { days: null, invalid: text };
  return { days, invalid: "" };
};

const returnWindowDays = (env = process.env) => {
  const parsed = parseReturnWindowDays(env);
  return parsed.days ?? DEFAULT_RETURN_WINDOW_DAYS;
};

module.exports = { DEFAULT_RETURN_WINDOW_DAYS, parseReturnWindowDays, returnWindowDays };
