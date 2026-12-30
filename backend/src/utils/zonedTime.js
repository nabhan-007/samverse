// Atlas hosts resolve local time as UTC; orders and date-only admin inputs are
// Indian-storefront dates (REPORT_TZ overrides for other storefronts).
const reportTz = () => process.env.REPORT_TZ || "Asia/Kolkata";

const tzParts = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const out = {};
  for (const part of parts) if (part.type !== "literal") out[part.type] = Number(part.value);
  return out;
};

const offsetAt = (ms, timeZone) => {
  const p = tzParts(new Date(ms), timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};

// Wall-clock time in `timeZone` -> UTC Date. A second pass covers DST shifts.
const zonedTime = (
  year,
  month,
  day,
  timeZone = reportTz(),
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
) => {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const offset = offsetAt(wall, timeZone);
  let utc = wall - offset;
  const check = offsetAt(utc, timeZone);
  if (check !== offset) utc = wall - check;
  return new Date(utc);
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// Date-only strings mean the whole storefront day (REPORT_TZ), so endOfDay
// lands on 23:59:59.999 local; datetimes are parsed as-is.
const parseZonedDate = (value, { endOfDay = false } = {}) => {
  if (value === null || value === undefined || value === "") return null;
  const raw = typeof value === "string" ? value.trim() : value;
  if (typeof raw === "string" && DATE_ONLY.test(raw)) {
    const [year, month, day] = raw.split("-").map(Number);
    const local = endOfDay
      ? zonedTime(year, month, day, undefined, 23, 59, 59, 999)
      : zonedTime(year, month, day);
    return Number.isNaN(local.getTime()) ? null : local;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

module.exports = { reportTz, tzParts, zonedTime, parseZonedDate };
