const validateCoupon = (body = {}) => {
  const errors = {};

  const code = String(body.code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,20}$/.test(code))
    errors.code = "Use 3–20 letters, numbers or hyphens";

  if (!["flat", "percent"].includes(body.type))
    errors.type = "Choose flat or percent";

  const value = Number(body.value);
  if (!Number.isFinite(value) || value <= 0) errors.value = "Enter a valid value";
  else if (body.type === "percent" && value > 100)
    errors.value = "A percentage coupon cannot exceed 100%";

  if (body.minCartValue !== undefined && body.minCartValue !== "" && Number(body.minCartValue) < 0)
    errors.minCartValue = "Minimum cart value cannot be negative";
  if (body.maxDiscount !== undefined && body.maxDiscount !== "" && Number(body.maxDiscount) < 0)
    errors.maxDiscount = "Discount cap cannot be negative";
  if (body.maxUses !== undefined && body.maxUses !== "" && (!Number.isInteger(Number(body.maxUses)) || Number(body.maxUses) < 1))
    errors.maxUses = "Enter a whole number, 1 or more";
  if (body.maxUsesPerUser !== undefined && body.maxUsesPerUser !== "" && (!Number.isInteger(Number(body.maxUsesPerUser)) || Number(body.maxUsesPerUser) < 1))
    errors.maxUsesPerUser = "Enter a whole number, 1 or more";
  if (body.expiresAt && Number.isNaN(Date.parse(body.expiresAt)))
    errors.expiresAt = "Enter a valid date";

  if (!["all", "category", "product"].includes(body.scope || "all"))
    errors.scope = "Invalid scope";
  if (!["catalog", "payment", "category"].includes(body.stackGroup || "catalog"))
    errors.stackGroup = "Invalid group";

  return errors;
};

module.exports = { validateCoupon };
