const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const imageStore = require("../utils/imageStore");
const pricing = require("../utils/pricing");

const MAX_VARIANTS = 10;
const MAX_IMAGES = 10;

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const labelOf = (variant) => {
  const { storage = "", colour = "" } = variant.attributes || {};
  return [storage, colour].filter(Boolean).join(" / ") || "Default";
};

const view = (variant, discount = null) => {
  const price = pricing.effectivePrice(variant.price, discount);
  return {
    _id: variant._id,
    sku: variant.sku,
    attributes: variant.attributes || {},
    label: labelOf(variant),
    mrp: variant.mrp,
    price,
    discountPercent: pricing.percentOff(variant.mrp, price),
    stock: variant.stock,
    images: variant.images || [],
    isDefault: Boolean(variant.isDefault),
    status: variant.status,
  };
};

const storageFromName = (product) => {
  const match = String(product.name || "").match(/(\d+)\s*(GB|TB)\s*$/i);
  if (match) return `${match[1]}${match[2].toUpperCase()}`;
  const first = product.specs?.storageGB?.[0];
  return first ? `${first}GB` : "";
};

const skuFor = (product, storage, fallback) =>
  `sv-${product.slug}-${storage || fallback}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const ensureDefault = async (product) => {
  const existing = await Variant.findOne({ product: product._id }).sort({ createdAt: 1 });
  if (existing) return existing;
  const storage = storageFromName(product);
  return Variant.create({
    product: product._id,
    sku: skuFor(product, storage, "default"),
    attributes: { storage },
    mrp: product.mrp,
    price: product.price,
    stock: product.stock,
    images: product.images,
    isDefault: true,
  });
};

// Product.price, mrp and stock mirror the active variants: cheapest price,
// its MRP, and total stock. Sorting and stock badges read those fields.
const syncProduct = async (productId) => {
  const variants = await Variant.find({ product: productId, status: "active" }).sort({
    price: 1,
    createdAt: 1,
  });
  if (variants.length === 0) return null;

  const cheapest = variants[0];
  await Variant.updateMany(
    { product: productId, _id: { $ne: cheapest._id } },
    { $set: { isDefault: false } },
  );
  if (!cheapest.isDefault) {
    cheapest.isDefault = true;
    await cheapest.save();
  }

  await Product.findByIdAndUpdate(productId, {
    $set: {
      price: cheapest.price,
      mrp: cheapest.mrp,
      stock: variants.reduce((sum, variant) => sum + variant.stock, 0),
    },
  });
  return variants;
};

const attach = async (products, applyDiscount = true) => {
  const list = (Array.isArray(products) ? products : [products]).filter(Boolean);
  if (list.length === 0) return products;
  const rows = await Variant.find({
    product: { $in: list.map((product) => product._id) },
    status: "active",
  })
    .sort({ price: 1, createdAt: 1 })
    .lean();

  const grouped = new Map();
  const discountById = new Map(
    list.map((product) => [String(product._id), applyDiscount ? product.discount : null]),
  );
  for (const row of rows) {
    const key = String(row.product);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(view(row, discountById.get(key)));
  }
  for (const product of list) product.variants = grouped.get(String(product._id)) || [];
  return products;
};

const resolve = async (productId, variantId) => {
  const variants = await Variant.find({ product: productId, status: "active" }).sort({
    price: 1,
    createdAt: 1,
  });
  if (variants.length === 0) return null;
  if (!variantId) return variants.find((variant) => variant.isDefault) || variants[0];
  const found = variants.find((variant) => String(variant._id) === String(variantId));
  if (!found) fail("Choose an available option for this product", 404);
  return found;
};

const cleanText = (value, max = 40) => String(value ?? "").trim().slice(0, max);

const cleanHex = (value) => {
  const hex = String(value ?? "").trim().toLowerCase();
  if (!hex) return "";
  if (!/^#[0-9a-f]{6}$/.test(hex)) fail("Colour hex must look like #1a2b3c", 400);
  return hex;
};

const rowNumber = (value, field) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) fail(`${field} must be zero or more`, 400);
  return number;
};

const replaceVariants = async (productId, rows) => {
  if (!Array.isArray(rows) || rows.length === 0) fail("A product needs at least one option", 400);
  if (rows.length > MAX_VARIANTS) fail(`A product can have at most ${MAX_VARIANTS} options`, 400);

  const product = await Product.findById(productId);
  if (!product) fail("Product not found", 404);

  const existing = await Variant.find({ product: productId });
  const byId = new Map(existing.map((variant) => [String(variant._id), variant]));
  const owned = new Map((product.images || []).map((image) => [image.publicId, image]));
  const pickedImages = (row) => {
    if (!Array.isArray(row.images)) return null;
    // An option row also sends its own uploaded images back, so a public id is
    // valid when the product owns it or it already sits on this same option.
    const own = new Map(
      (byId.get(String(row._id))?.images || []).map((image) => [image.publicId, image]),
    );
    const seenImages = new Set();
    const images = [];
    for (const image of row.images) {
      const publicId = String(image?.publicId ?? "").trim();
      const source = owned.get(publicId) || own.get(publicId);
      if (!publicId || !source) fail("That image does not belong to this product", 400);
      if (seenImages.has(publicId)) continue;
      seenImages.add(publicId);
      images.push({ url: source.url, publicId });
    }
    return images;
  };

  const cleaned = rows.map((row) => {
    const storage = cleanText(row.storage).toUpperCase();
    const colour = cleanText(row.colour);
    const colourHex = cleanHex(row.colourHex);
    const mrp = rowNumber(row.mrp, "MRP");
    const price = rowNumber(row.price, "Selling price");
    const stock = rowNumber(row.stock, "Stock");
    if (mrp <= 0) fail("MRP must be greater than zero", 400);
    if (price <= 0) fail("Selling price must be greater than zero", 400);
    if (price > mrp) fail("Selling price cannot be greater than MRP", 400);
    if (!Number.isInteger(stock)) fail("Stock must be a whole number", 400);
    return {
      _id: row._id ? String(row._id) : null,
      storage,
      colour,
      colourHex,
      mrp,
      price,
      stock,
      images: pickedImages(row),
    };
  });

  const seen = new Set();
  for (const row of cleaned) {
    const key = `${row.storage}|${row.colour}`.toLowerCase();
    if (seen.has(key)) fail("Each option needs a unique storage or colour", 400);
    seen.add(key);
  }

  const kept = new Set();

  for (const row of cleaned) {
    let variant = row._id ? byId.get(row._id) : null;
    if (row._id && !variant) fail("One of the options no longer exists", 404);
    if (!variant) {
      variant = existing.find(
        (candidate) =>
          candidate.attributes?.storage === row.storage &&
          candidate.attributes?.colour === row.colour,
      );
    }
    if (variant) {
      variant.attributes = { storage: row.storage, colour: row.colour, colourHex: row.colourHex };
      variant.mrp = row.mrp;
      variant.price = row.price;
      variant.stock = row.stock;
      variant.status = "active";
      // An empty list means "use the product images", the same rule a new
      // option follows, so both paths store the fallback.
      if (row.images && row.images.length === 0) variant.images = product.images;
      else if (row.images) variant.images = row.images;
      else if (variant.images.length === 0) variant.images = product.images;
      await variant.save();
    } else {
      variant = await Variant.create({
        product: productId,
        sku: skuFor(product, row.storage || row.colour, `v${existing.length + kept.size + 1}`),
        attributes: { storage: row.storage, colour: row.colour, colourHex: row.colourHex },
        mrp: row.mrp,
        price: row.price,
        stock: row.stock,
        images: row.images && row.images.length > 0 ? row.images : product.images,
      });
    }
    kept.add(String(variant._id));
  }

  for (const variant of existing) {
    if (kept.has(String(variant._id))) continue;
    variant.status = "unlisted";
    variant.isDefault = false;
    await variant.save();
  }

  const active = await syncProduct(productId);
  return (active || []).map(view);
};

const applyProductFields = async (product) => {
  const variants = await Variant.find({ product: product._id, status: "active" }).sort({
    price: 1,
    createdAt: 1,
  });
  if (variants.length === 0) return ensureDefault(product);
  if (variants.length > 1) return null;
  const [variant] = variants;
  variant.mrp = product.mrp;
  variant.price = product.price;
  variant.stock = product.stock;
  if (variant.images.length === 0) variant.images = product.images;
  await variant.save();
  return variant;
};

const findVariant = async (productId, variantId) => {
  const product = await Product.findById(productId);
  if (!product) fail("Product not found", 404);
  const variant = await Variant.findOne({ _id: variantId, product: product._id });
  if (!variant) fail("Option not found", 404);
  return { product, variant };
};

const addVariantImages = async (productId, variantId, files) => {
  const { product, variant } = await findVariant(productId, variantId);
  const list = (Array.isArray(files) ? files : []).filter((file) => file?.buffer);
  if (list.length === 0) fail("Choose at least one image", 400);
  if (variant.images.length + list.length > MAX_IMAGES)
    fail(`An option can have at most ${MAX_IMAGES} images`, 400);

  const saved = [];
  try {
    for (const file of list) saved.push(await imageStore.save(file));
    variant.images = [...variant.images, ...saved];
    await variant.save();
  } catch (error) {
    // The database has no record of a partial upload, so the stored objects
    // must not be left behind.
    await Promise.all(saved.map((image) => imageStore.remove(image.publicId).catch(() => {})));
    throw error;
  }

  return adminView(product._id);
};

const removeVariantImage = async (productId, variantId, publicId) => {
  const { product, variant } = await findVariant(productId, variantId);
  const key = String(publicId ?? "").trim();
  if (!key) fail("Choose an image to remove", 400);
  if (!variant.images.some((image) => image.publicId === key))
    fail("That image is not on this option", 404);

  variant.images = variant.images.filter((image) => image.publicId !== key);
  await variant.save();

  // Option images are often copies of product images, so the stored object is
  // only removed when nothing else still points at it.
  const onProduct = (product.images || []).some((image) => image.publicId === key);
  const onOtherVariant = await Variant.exists({ "images.publicId": key });
  // The row is already saved; a storage failure must not turn that into a 500.
  if (!onProduct && !onOtherVariant) await imageStore.remove(key).catch(() => {});

  return adminView(product._id);
};

const adminView = async (productId) => {
  const rows = await Variant.find({ product: productId, status: "active" }).sort({
    price: 1,
    createdAt: 1,
  });
  return rows.map((row) => ({ ...view(row), stock: row.stock }));
};

module.exports = {
  MAX_VARIANTS,
  labelOf,
  view,
  storageFromName,
  ensureDefault,
  syncProduct,
  attach,
  resolve,
  replaceVariants,
  applyProductFields,
  addVariantImages,
  removeVariantImage,
  adminView,
};
