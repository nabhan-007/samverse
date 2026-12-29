// Expands a manifest item into variant rows. Items without colours keep their
// existing variants rows untouched.
const splitStock = (stock, count) => {
  const total = Math.max(0, Math.floor(Number(stock) || 0));
  const each = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, index) => each + (index < extra ? 1 : 0));
};

const MIN_IMAGES = 3;
const MAX_IMAGES = 10;
const imageId = (image) => (typeof image === "string" ? image : image?.publicId) || "";

const expandColourVariants = (item, storage = "") => {
  const existing = Array.isArray(item?.variants) ? item.variants : [];
  const colours = (Array.isArray(item?.colours) ? item.colours : []).filter(
    (colour) => colour && String(colour.name ?? "").trim(),
  );
  if (colours.length === 0) return existing;

  // Colour photos are often one or two angles; top up from the product gallery
  // so each option still has the three-image minimum. An empty list stays empty
  // and falls back to the product images at display time.
  const productImages = (Array.isArray(item?.images) ? item.images : [])
    .map(imageId)
    .filter(Boolean);

  const bases = existing.length
    ? existing
    : [{ storage, mrp: item.mrp, price: item.price, stock: item.stock }];
  const rows = [];
  for (const base of bases) {
    const stocks = splitStock(base.stock, colours.length);
    colours.forEach((colour, index) => {
      const images = [];
      const seen = new Set();
      for (const image of Array.isArray(colour.images) ? colour.images : []) {
        const publicId = imageId(image);
        if (!publicId || seen.has(publicId)) continue;
        seen.add(publicId);
        images.push({ publicId });
      }
      if (images.length > 0) {
        for (const publicId of productImages) {
          if (images.length >= MIN_IMAGES || images.length >= MAX_IMAGES) break;
          if (seen.has(publicId)) continue;
          seen.add(publicId);
          images.push({ publicId });
        }
      }
      rows.push({
        storage: base.storage || "",
        colour: String(colour.name).trim(),
        colourHex: colour.hex || "",
        mrp: base.mrp,
        price: base.price,
        stock: stocks[index],
        images: images.slice(0, MAX_IMAGES),
      });
    });
  }
  return rows;
};

module.exports = { expandColourVariants };
