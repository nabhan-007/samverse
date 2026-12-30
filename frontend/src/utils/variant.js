// A swatch only renders for a real #rrggbb value; anything else is treated as
// "no colour set" rather than passing junk into a style attribute.
export const colourSwatch = (variant) => {
  const hex = variant?.attributes?.colourHex || "";
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : "";
};

const stockOf = (variant) => Number(variant?.stock) || 0;
const storageOf = (variant) => variant?.attributes?.storage || "";
const colourOf = (variant) => variant?.attributes?.colour || "";

export const storageSize = (label) => {
  const match = String(label || "").trim().match(/^(\d+(?:\.\d+)?)\s*(GB|TB)$/i);
  if (!match) return null;
  const value = Number(match[1]);
  return match[2].toUpperCase() === "TB" ? value * 1024 : value;
};

export const sortStorages = (labels) => {
  const order = new Map();
  for (const label of labels || []) {
    if (label && !order.has(label)) order.set(label, order.size);
  }
  return [...order.keys()].sort((a, b) => {
    const left = storageSize(a);
    const right = storageSize(b);
    if (left === null && right === null) return order.get(a) - order.get(b);
    if (left === null) return 1;
    if (right === null) return -1;
    return left - right || order.get(a) - order.get(b);
  });
};

export const variantColours = (variants) => {
  const seen = new Set();
  for (const variant of variants || []) {
    const colour = colourOf(variant);
    if (colour) seen.add(colour);
  }
  return [...seen];
};

export const variantStorages = (variants) => {
  const labels = [];
  for (const variant of variants || []) {
    const storage = storageOf(variant);
    if (storage) labels.push(storage);
  }
  return sortStorages(labels);
};

export const initialVariant = (variants) => {
  const list = Array.isArray(variants) ? variants : [];
  if (!list.length) return null;
  const fallback = list.find((variant) => variant.isDefault);
  if (fallback && stockOf(fallback) > 0) return fallback;
  const inStock = list.find((variant) => stockOf(variant) > 0);
  if (inStock) return inStock;
  return fallback || list[0];
};

export const variantFor = (variants, colour, storage) =>
  (variants || []).find(
    (variant) => colourOf(variant) === (colour || "") && storageOf(variant) === (storage || ""),
  ) || null;

export const chooseColour = (variants, current, colour) => {
  const pool = (variants || []).filter((variant) => colourOf(variant) === colour);
  if (pool.length === 0) return current || null;
  const storage = storageOf(current);
  const sameStorage = pool.find((variant) => storageOf(variant) === storage);
  if (sameStorage && stockOf(sameStorage) > 0) return sameStorage;
  const inStock = pool.find((variant) => stockOf(variant) > 0);
  if (inStock) return inStock;
  return sameStorage || pool[0];
};

export const chooseStorage = (variants, current, storage) => {
  const match = variantFor(variants, colourOf(current), storage);
  if (!match || stockOf(match) <= 0) return current || null;
  return match;
};

export const soldOutColour = (variants, colour) => {
  const pool = (variants || []).filter((variant) => colourOf(variant) === colour);
  return pool.length > 0 && pool.every((variant) => stockOf(variant) <= 0);
};

export const availableStorages = (variants, colour) => {
  const labels = [];
  for (const variant of variants || []) {
    if (colourOf(variant) === colour && stockOf(variant) > 0 && storageOf(variant)) {
      labels.push(storageOf(variant));
    }
  }
  return sortStorages(labels);
};
