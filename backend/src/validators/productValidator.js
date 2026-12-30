const messages = require("../constants/messages");

const NAME_PATTERN = /^[\p{L}\p{N} .,&+()-]+$/u;

const readSpecs = (raw) => {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try {
    const value = JSON.parse(String(raw));
    return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

const listValues = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
  return [];
};

const validateProduct = (body = {}) => {
  const errors = {};

  const name = String(body.name ?? "").trim();
  if (name.length < 2) errors.name = messages.validation.nameMin2;
  else if (name.length > 80) errors.name = messages.validation.nameMax80;
  else if (!NAME_PATTERN.test(name))
    errors.name = messages.validation.nameChars;

  if (body.slug && String(body.slug).trim() !== "") {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(body.slug).trim()))
      errors.slug = messages.validation.slugInvalid;
  }

  if (!/^[0-9a-fA-F]{24}$/.test(String(body.category ?? "")))
    errors.category = messages.validation.categoryRequired;

  const mrp = Number(body.mrp);
  const price = Number(body.price);
  if (!Number.isInteger(mrp) || mrp <= 0) errors.mrp = messages.validation.mrpInvalid;
  if (!Number.isInteger(price) || price <= 0) errors.price = messages.validation.priceInvalid;
  else if (Number.isInteger(mrp) && price > mrp)
    errors.price = messages.validation.priceAboveMrp;

  const stock = Number(body.stock);
  if (!Number.isInteger(stock) || stock < 0)
    errors.stock = messages.validation.stockWhole;

  const specs = readSpecs(body.specs);
  if (specs === undefined) {
    errors.specs = messages.validation.specsUnreadable;
  } else if (specs) {
    const checkNumber = (key, label, integer) => {
      const value = specs[key];
      if (value === undefined || value === null || value === "") return;
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0 || (integer && !Number.isInteger(number)))
        errors[`specs.${key}`] = integer
          ? messages.validation.specWholeNumber(label)
          : messages.validation.specPositive(label);
    };
    const checkList = (key, label, integer) => {
      const values = listValues(specs[key]);
      if (!values.length) return;
      const valid = values.every((item) => {
        const number = Number(item);
        return Number.isFinite(number) && number > 0 && (!integer || Number.isInteger(number));
      });
      if (!valid)
        errors[`specs.${key}`] = integer
          ? messages.validation.specWholeNumbers(label)
          : messages.validation.specPositive(label);
    };

    checkNumber("displaySize", "Display size", false);
    checkNumber("refreshRate", "Refresh rate", true);
    checkNumber("batteryMah", "Battery", true);
    checkNumber("weightGrams", "Weight", false);
    checkList("ramGB", "RAM", true);
    checkList("storageGB", "Storage", true);
    checkList("cameraMP", "Camera", false);
  }

  return errors;
};

module.exports = { validateProduct };
