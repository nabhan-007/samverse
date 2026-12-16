// A swatch only renders for a real #rrggbb value; anything else is treated as
// "no colour set" rather than passing junk into a style attribute.
export const colourSwatch = (variant) => {
  const hex = variant?.attributes?.colourHex || "";
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : "";
};
