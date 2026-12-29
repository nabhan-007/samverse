const mongoose = require("mongoose");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const imageStore = require("../utils/imageStore");
const pricing = require("../utils/pricing");
const {
  BAD_REQUEST,
  NOT_FOUND,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const MAX_VARIANTS = 24;
const MIN_IMAGES = 3;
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

const skuFor = (product, storage, colour, fallback) =>
  `sv-${product.slug}-${[storage, colour].filter(Boolean).join("-") || fallback}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const optionKey = (storage, colour) =>
  `${String(storage ?? "").trim().toUpperCase()}|${String(colour ?? "").trim().toLowerCase()}`;

const ensureDefault = async (product) => {
  const existing = await Variant.findOne({ product: product._id }).sort({ createdAt: 1 });
  if (existing) return existing;
  const storage = storageFromName(product);
  return Variant.create({
    product: product._id,
    sku: skuFor(product, storage, "", "default"),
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
const syncProduct = async (productId, session = null) => {
  const query = Variant.find({ product: productId, status: "active" }).sort({
    price: 1,
    createdAt: 1,
  });
  if (session) query.session(session);
  const variants = await query;
  if (variants.length === 0) return null;

  const cheapest = variants[0];
  await Variant.updateMany(
    { product: productId, _id: { $ne: cheapest._id } },
    { $set: { isDefault: false } },
    session ? { session } : {},
  );
  if (!cheapest.isDefault) {
    cheapest.isDefault = true;
    await cheapest.save(session ? { session } : {});
  }

  await Product.findByIdAndUpdate(
    productId,
    {
      $set: {
        price: cheapest.price,
        mrp: cheapest.mrp,
        stock: variants.reduce((sum, variant) => sum + variant.stock, 0),
      },
    },
    session ? { session } : {},
  );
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
  if (!found) fail(messages.variant.chooseAvailableOption, NOT_FOUND);
  return found;
};

const cleanText = (value, max = 40) => String(value ?? "").trim().slice(0, max);

const cleanHex = (value) => {
  const hex = String(value ?? "").trim().toLowerCase();
  if (!hex) return "";
  if (!/^#[0-9a-f]{6}$/.test(hex)) fail(messages.validation.colourHex, BAD_REQUEST);
  return hex;
};

const rowNumber = (value, field) => {
  if (value === "" || value === null || value === undefined)
    fail(messages.validation.variantFieldRequired(field), BAD_REQUEST);
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) fail(messages.validation.variantFieldNonNegative(field), BAD_REQUEST);
  return number;
};

const replaceVariants = async (productId, rows) => {
  if (!Array.isArray(rows) || rows.length === 0) fail(messages.variant.atLeastOneOption, BAD_REQUEST);
  if (rows.length > MAX_VARIANTS) fail(messages.variant.maxOptions(MAX_VARIANTS), BAD_REQUEST);

  const cleaned = rows.map((row) => {
    const storage = cleanText(row.storage).toUpperCase();
    const colour = cleanText(row.colour);
    const colourHex = cleanHex(row.colourHex);
    const mrp = rowNumber(row.mrp, "MRP");
    const price = rowNumber(row.price, "Selling price");
    const stock = rowNumber(row.stock, "Stock");
    if (mrp <= 0) fail(messages.validation.variantMrpPositive, BAD_REQUEST);
    if (price <= 0) fail(messages.validation.variantPricePositive, BAD_REQUEST);
    if (price > mrp) fail(messages.validation.priceAboveMrp, BAD_REQUEST);
    if (!Number.isInteger(stock)) fail(messages.validation.variantStockWhole, BAD_REQUEST);
    return {
      _id: row._id ? String(row._id) : null,
      storage,
      colour,
      colourHex,
      mrp,
      price,
      stock,
      images: row.images,
    };
  });

  const seen = new Set();
  for (const row of cleaned) {
    const key = optionKey(row.storage, row.colour);
    if (seen.has(key)) fail(messages.variant.uniqueOption, BAD_REQUEST);
    seen.add(key);
  }

  const session = await mongoose.startSession();
  let active = null;
  try {
    await session.withTransaction(async () => {
      const product = await Product.findById(productId).session(session);
      if (!product) fail(messages.common.productNotFound, NOT_FOUND);

      const existing = await Variant.find({ product: productId }).session(session);
      const byId = new Map(existing.map((variant) => [String(variant._id), variant]));
      // Unlisted rows keep their SKU too, so every stored SKU is taken.
      const usedSkus = new Set(existing.map((variant) => variant.sku));
      const newSku = (row) => {
        const base = skuFor(product, row.storage, row.colour, `v${existing.length + kept.size + 1}`);
        let sku = base;
        for (let n = 2; usedSkus.has(sku); n += 1) sku = `${base}-${n}`;
        usedSkus.add(sku);
        return sku;
      };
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
          if (!publicId || !source) fail(messages.variant.imageNotOwned, BAD_REQUEST);
          if (seenImages.has(publicId)) continue;
          seenImages.add(publicId);
          images.push({ url: source.url, publicId });
        }
        // Empty means fall back to product images; any non-empty override needs
        // the same three-image minimum the product gallery enforces.
        if (images.length > 0 && images.length < MIN_IMAGES)
          fail(messages.variant.minImages(MIN_IMAGES), BAD_REQUEST);
        if (images.length > MAX_IMAGES)
          fail(messages.variant.maxImages(MAX_IMAGES), BAD_REQUEST);
        return images;
      };

      const kept = new Set();
      for (const row of cleaned) {
        const images = pickedImages(row);
        let variant = row._id ? byId.get(row._id) : null;
        if (row._id && !variant) fail(messages.variant.optionGone, NOT_FOUND);
        if (!variant) {
          const key = optionKey(row.storage, row.colour);
          variant = existing.find(
            (candidate) => optionKey(candidate.attributes?.storage, candidate.attributes?.colour) === key,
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
          if (images && images.length === 0) variant.images = product.images;
          else if (images) variant.images = images;
          else if (variant.images.length === 0) variant.images = product.images;
          await variant.save({ session });
        } else {
          variant = new Variant({
            product: productId,
            sku: newSku(row),
            attributes: { storage: row.storage, colour: row.colour, colourHex: row.colourHex },
            mrp: row.mrp,
            price: row.price,
            stock: row.stock,
            images: images && images.length > 0 ? images : product.images,
          });
          await variant.save({ session });
        }
        kept.add(String(variant._id));
      }

      for (const variant of existing) {
        if (kept.has(String(variant._id))) continue;
        variant.status = "unlisted";
        variant.isDefault = false;
        await variant.save({ session });
      }

      active = await syncProduct(productId, session);
    });
  } finally {
    await session.endSession();
  }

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
  if (!product) fail(messages.common.productNotFound, NOT_FOUND);
  const variant = await Variant.findOne({ _id: variantId, product: product._id });
  if (!variant) fail(messages.common.optionNotFound, NOT_FOUND);
  return { product, variant };
};

const addVariantImages = async (productId, variantId, files) => {
  const { product, variant } = await findVariant(productId, variantId);
  const list = (Array.isArray(files) ? files : []).filter((file) => file?.buffer);
  if (list.length === 0) fail(messages.variant.chooseImage, BAD_REQUEST);
  const total = variant.images.length + list.length;
  if (total < MIN_IMAGES) fail(messages.variant.minImages(MIN_IMAGES), BAD_REQUEST);
  if (total > MAX_IMAGES) fail(messages.variant.maxImages(MAX_IMAGES), BAD_REQUEST);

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
  if (!key) fail(messages.variant.chooseImageToRemove, BAD_REQUEST);
  if (!variant.images.some((image) => image.publicId === key))
    fail(messages.variant.imageNotOnOption, NOT_FOUND);

  const remaining = variant.images.filter((image) => image.publicId !== key);
  if (remaining.length < MIN_IMAGES) fail(messages.variant.minImages(MIN_IMAGES), BAD_REQUEST);
  variant.images = remaining;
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
