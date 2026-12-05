const validateCategory = ({ name, slug } = {}) => {
  const errors = {};

  const clean = String(name ?? "").trim();
  if (clean.length < 2) errors.name = "Name must be at least 2 characters";
  else if (clean.length > 40) errors.name = "Name must be at most 40 characters";

  if (slug !== undefined && String(slug).trim() !== "") {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(slug).trim()))
      errors.slug = "Use lowercase letters, numbers and hyphens";
  }

  return errors;
};

module.exports = { validateCategory };
