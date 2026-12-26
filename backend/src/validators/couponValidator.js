const messages = require("../constants/messages");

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

  if (body.minCartValue !== undefined && body.minCartValue !== null && body.minCartValue !== "" && Number(body.minCartValue) < 0)
    errors.minCartValue = messages.validation.minCartNegative;
  if (body.maxDiscount !== undefined && body.maxDiscount !== null && body.maxDiscount !== "" && Number(body.maxDiscount) < 0)
    errors.maxDiscount = messages.validation.maxDiscountNegative;
  if (body.maxUses !== undefined && body.maxUses !== null && body.maxUses !== "" && (!Number.isInteger(Number(body.maxUses)) || Number(body.maxUses) < 1))
    errors.maxUses = messages.validation.wholeNumberMin1;
  if (body.maxUsesPerUser !== undefined && body.maxUsesPerUser !== null && body.maxUsesPerUser !== "" && (!Number.isInteger(Number(body.maxUsesPerUser)) || Number(body.maxUsesPerUser) < 1))
    errors.maxUsesPerUser = messages.validation.wholeNumberMin1;
  if (body.expiresAt && Number.isNaN(Date.parse(body.expiresAt)))
    errors.expiresAt = messages.validation.dateInvalid;

  if (!["all", "category", "product"].includes(body.scope || "all"))
    errors.scope = messages.validation.scopeInvalid;
  if (!["catalog", "payment", "category"].includes(body.stackGroup || "catalog"))
    errors.stackGroup = messages.validation.groupInvalid;

  return errors;
};

module.exports = { validateCoupon };
