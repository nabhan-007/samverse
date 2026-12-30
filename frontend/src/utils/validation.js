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

export const nameError = (value) => {
  const name = typeof value === "string" ? value.trim() : "";
  if (name.length < 3) return "Name must be at least 3 characters";
  if (/\d/.test(name)) return "Name cannot contain numbers";
  if (!/^[\p{L} ]+$/u.test(name)) return "Name can contain only letters and spaces";
  return "";
};

export const profileErrors = ({ name, phone }) => {
  const errors = {};
  const nameProblem = nameError(name);
  if (nameProblem) errors.name = nameProblem;
  if (phone && !isPhone(phone))
    errors.phone = "Enter a valid 10-digit mobile number";
  return errors;
};

export const hasErrors = (errors) => Object.values(errors).some(Boolean);
