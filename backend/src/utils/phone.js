const compact = (value) => String(value ?? "").replace(/[\s-]/g, "");

const isPhone = (value) => {
  const s = compact(value);
  // a plus sign means the country code is explicit, so require +91 + 10 digits
  if (s.startsWith("+")) return /^\+91[6-9]\d{9}$/.test(s);
  return /^[6-9]\d{9}$/.test(s) || /^91[6-9]\d{9}$/.test(s);
};

const normalizePhone = (value) => {
  const digits = compact(value).replace(/\D/g, "");
  // 12 digits starting 91 is the country code, not a local number starting 91
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return `+91${local}`;
};

module.exports = { isPhone, normalizePhone };
