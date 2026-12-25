const messages = require("../constants/messages");

const validateCategory = ({ name, slug } = {}) => {
  const errors = {};

  const clean = String(name ?? "").trim();
  if (clean.length < 2) errors.name = messages.validation.nameMin2;
  else if (clean.length > 40) errors.name = messages.validation.nameMax40;

  if (slug !== undefined && String(slug).trim() !== "") {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(slug).trim()))
      errors.slug = messages.validation.slugInvalid;
  }

  return errors;
};

module.exports = { validateCategory };
