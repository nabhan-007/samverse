const localDigits = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
};

export const isPhone = (value) => {
  const s = String(value || "").replace(/[\s-]/g, "");
  if (s.startsWith("+")) return /^\+91[6-9]\d{9}$/.test(s);
  return /^[6-9]\d{9}$/.test(s) || /^91[6-9]\d{9}$/.test(s);
};

export const localPhone = (value) => localDigits(value);

export const formatPhone = (value) => {
  const local = localDigits(value);
  return local.length === 10 ? `+91 ${local.slice(0, 5)} ${local.slice(5)}` : value;
};
