const localDigits = (value) => {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
};

export const isPhone = (value) => {
  const s = String(value || "").replace(/[\s-]/g, "");
  if (s.startsWith("+")) return /^\+91[6-9]\d{9}$/.test(s);
  return /^[6-9]\d{9}$/.test(s) || /^91[6-9]\d{9}$/.test(s);
};

export const localPhone = (value) => localDigits(value);

export const formatLocalPhone = (digits) => {
  const d = String(digits || "").replace(/\D/g, "").slice(0, 10);
  return d.length <= 5 ? d : `${d.slice(0, 5)} ${d.slice(5)}`;
};

export const formatPhone = (value) => {
  const local = localDigits(value);
  return local.length === 10 ? `+91 ${local.slice(0, 5)} ${local.slice(5)}` : value;
};

// Turns whatever sits in the field (typed, pasted `+91 …`, `0…` or a foreign
// code) into up to 10 local digits. A foreign country code is flagged so the
// field can explain why the number was rejected.
export const parsePhoneInput = (raw) => {
  const text = String(raw ?? "");
  const intl = text.match(/^\s*(?:\+|00)\s*(\d*)/);
  if (intl) {
    const code = intl[1];
    if (code && !code.startsWith("91")) return { digits: "", foreign: Boolean(code) };
    const rest = code.startsWith("91") ? text.slice(intl[0].length) : text;
    return { digits: rest.replace(/\D/g, "").slice(0, 10), foreign: false };
  }

  let digits = text.replace(/\D/g, "");
  if (digits.length >= 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  return { digits: digits.slice(0, 10), foreign: false };
};
