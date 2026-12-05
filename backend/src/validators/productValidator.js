const validateProduct = (body = {}) => {
  const errors = {};

  const name = String(body.name ?? "").trim();
  if (name.length < 2) errors.name = "Name must be at least 2 characters";
  else if (name.length > 80) errors.name = "Name must be at most 80 characters";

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

  return errors;
};

module.exports = { validateProduct };
