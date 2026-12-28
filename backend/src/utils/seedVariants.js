// Expands a manifest item into variant rows. Items without colours keep their
// existing variants rows untouched.
const splitStock = (stock, count) => {
  const total = Math.max(0, Math.floor(Number(stock) || 0));
  const each = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, index) => each + (index < extra ? 1 : 0));
};

const expandColourVariants = (item, storage = "") => {
  const existing = Array.isArray(item?.variants) ? item.variants : [];
  const colours = (Array.isArray(item?.colours) ? item.colours : []).filter(
    (colour) => colour && String(colour.name ?? "").trim(),
  );
  if (colours.length === 0) return existing;

  const bases = existing.length
    ? existing
    : [{ storage, mrp: item.mrp, price: item.price, stock: item.stock }];
  const rows = [];
  for (const base of bases) {
    const stocks = splitStock(base.stock, colours.length);
    colours.forEach((colour, index) => {
      rows.push({
        storage: base.storage || "",
        colour: String(colour.name).trim(),
        colourHex: colour.hex || "",
        mrp: base.mrp,
        price: base.price,
        stock: stocks[index],
        images: (Array.isArray(colour.images) ? colour.images : []).map((image) => ({
          publicId: typeof image === "string" ? image : image.publicId,
        })),
      });
    });
  }
  return rows;
};

module.exports = { expandColourVariants };
