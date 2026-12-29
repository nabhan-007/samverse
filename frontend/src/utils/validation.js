import { isPhone } from "./phone";

// Mirrors backend/src/validators so the same messages show before a request.
export const emailError = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? ""))
    ? ""
    : "Enter a valid email address";

export const passwordError = (password) => {
  if (typeof password !== "string" || password.length < 8)
    return "Password must be at least 8 characters";
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password))
    return "Use upper case, lower case and a number";
  return "";
};

export const profileErrors = ({ name, phone }) => {
  const errors = {};
  if (typeof name !== "string" || name.trim().length < 3)
    errors.name = "Name must be at least 3 characters";
  else if (/\d/.test(name)) errors.name = "Name cannot contain numbers";
  if (phone && !isPhone(phone))
    errors.phone = "Enter a valid 10-digit mobile number";
  return errors;
};

export const hasErrors = (errors) => Object.values(errors).some(Boolean);
