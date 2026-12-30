const messages = require("../constants/messages");
const { zonedTime } = require("../utils/zonedTime");

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// A date-only value from the admin date input means the whole storefront day
// (REPORT_TZ, India by default), so the coupon stays live through 23:59:59.999
// IST even on a UTC host. Datetimes are parsed as-is.
const parseExpiresAt = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const raw = typeof value === "string" ? value.trim() : value;
  if (typeof raw === "string" && DATE_ONLY.test(raw)) {
    const [year, month, day] = raw.split("-").map(Number);
    const endOfDay = zonedTime(year, month, day, undefined, 23, 59, 59, 999);
    return Number.isNaN(endOfDay.getTime()) ? null : endOfDay;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const validateCoupon = (body = {}) => {
  const errors = {};

  const code = String(body.code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,20}$/.test(code))
    errors.code = messages.validation.couponCode;

  if (!["flat", "percent"].includes(body.type))
    errors.type = messages.validation.couponType;

  const value = Number(body.value);
  if (!Number.isFinite(value) || value <= 0) errors.value = messages.validation.valueInvalid;
  else if (body.type === "percent" && value > 100)
    errors.value = messages.validation.percentMax;

  const minCartValue = Number(body.minCartValue);
  if (body.minCartValue !== undefined && body.minCartValue !== null && body.minCartValue !== "" && (!Number.isFinite(minCartValue) || minCartValue < 0))
    errors.minCartValue = messages.validation.minCartNegative;
  const maxDiscount = Number(body.maxDiscount);
  if (body.maxDiscount !== undefined && body.maxDiscount !== null && body.maxDiscount !== "" && (!Number.isFinite(maxDiscount) || maxDiscount < 0))
    errors.maxDiscount = messages.validation.maxDiscountNegative;
  if (body.maxUses !== undefined && body.maxUses !== null && body.maxUses !== "" && (!Number.isInteger(Number(body.maxUses)) || Number(body.maxUses) < 1))
    errors.maxUses = messages.validation.wholeNumberMin1;
  if (body.maxUsesPerUser !== undefined && body.maxUsesPerUser !== null && body.maxUsesPerUser !== "" && (!Number.isInteger(Number(body.maxUsesPerUser)) || Number(body.maxUsesPerUser) < 1))
    errors.maxUsesPerUser = messages.validation.wholeNumberMin1;
  if (body.expiresAt && !parseExpiresAt(body.expiresAt))
    errors.expiresAt = messages.validation.dateInvalid;

  if (!["all", "category", "product"].includes(body.scope || "all"))
    errors.scope = messages.validation.scopeInvalid;
  if (!["catalog", "payment", "category"].includes(body.stackGroup || "catalog"))
    errors.stackGroup = messages.validation.groupInvalid;

  return errors;
};

module.exports = { validateCoupon, parseExpiresAt };
