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
  if (name.length < 2) errors.name = "Name must be at least 2 characters";
  else if (name.length > 80) errors.name = "Name must be at most 80 characters";
  else if (!NAME_PATTERN.test(name))
    errors.name = "Use letters, numbers, spaces and . , & + ( ) - only";

  if (body.slug && String(body.slug).trim() !== "") {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(body.slug).trim()))
      errors.slug = "Use lowercase letters, numbers and hyphens";
  }

  if (!/^[0-9a-fA-F]{24}$/.test(String(body.category ?? "")))
    errors.category = "Choose a category";

  const mrp = Number(body.mrp);
  const price = Number(body.price);
  if (!Number.isFinite(mrp) || mrp <= 0) errors.mrp = "Enter a valid MRP";
  if (!Number.isFinite(price) || price <= 0) errors.price = "Enter a valid selling price";
  else if (Number.isFinite(mrp) && price > mrp)
    errors.price = "Selling price cannot be greater than MRP";

  const stock = Number(body.stock);
  if (!Number.isInteger(stock) || stock < 0)
    errors.stock = "Stock must be a whole number, 0 or more";

  const specs = readSpecs(body.specs);
  if (specs === undefined) {
    errors.specs = "Could not read specifications";
  } else if (specs) {
    const checkNumber = (key, label, integer) => {
      const value = specs[key];
      if (value === undefined || value === null || value === "") return;
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0 || (integer && !Number.isInteger(number)))
        errors[`specs.${key}`] = integer
          ? `${label} must be a whole number greater than 0`
          : `${label} must be greater than 0`;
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
          ? `${label} must be whole numbers greater than 0`
          : `${label} must be greater than 0`;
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
