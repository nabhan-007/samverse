const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const Variant = require("../models/variantModel");
const imageStore = require("../utils/imageStore");
const pricing = require("../utils/pricing");
const variantService = require("./variantService");
const {
  BAD_REQUEST,
  CONFLICT,
  NOT_FOUND,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const slugify = (name) =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const productView = (product) => {
  const saleLive = pricing.isLive(product.discount);
  return {
    _id: product._id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    brand: product.brand,
    category: product.category,
    images: product.images,
    mrp: product.mrp,
    // Admin reads base prices: a sale is a window, not a new base price.
    price: product.price,
    salePrice: saleLive ? pricing.effectivePrice(product.price, product.discount) : null,
    discountPercent: pricing.percentOff(product.mrp, pricing.effectivePrice(product.price, product.discount)),
    saleEndsAt: saleLive ? product.discount.endsAt || null : null,
    discount: product.discount?.type
      ? {
          type: product.discount.type,
          value: product.discount.value,
          startsAt: product.discount.startsAt || null,
          endsAt: product.discount.endsAt || null,
          live: saleLive,
        }
      : null,
    stock: product.stock,
    highlights: product.highlights,
    specs: product.specs || {},
    rating: product.rating,
    status: product.status,
    variants: product.variants || [],
    variantCount: product.variants?.length || 0,
    priceFrom: (product.variants?.length || 0) > 1,
    codEligible: product.codEligible !== false,
    homePlacement: product.homePlacement || "none",
    dealEndsAt: product.dealEndsAt || null,
    createdAt: product.createdAt,
  };
};

const parseImages = (raw) => {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (item) =>
          item &&
          typeof item.url === "string" &&
          typeof item.publicId === "string" &&
          item.publicId.trim(),
      )
      .map((item) => ({ url: item.url, publicId: item.publicId.trim() }));
  } catch {
    return [];
  }
};

const parseHighlights = (raw) => {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value)) return value.map(String).slice(0, 10);
  } catch {
    // fall through to comma-separated text
  }
  return String(raw)
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
};

const SPEC_STRING_KEYS = ["displayType", "resolution", "os", "chipset", "wifi", "bluetooth", "waterResistance"];
const SPEC_NUMBER_KEYS = ["displaySize", "refreshRate", "batteryMah", "weightGrams"];
const SPEC_NUMBER_LIST_KEYS = ["ramGB", "storageGB", "cameraMP"];
const SPEC_BOOL_KEYS = ["network5g", "network4g", "nfc", "dualSim", "fingerprint"];

const parseSpecs = (raw) => {
  let value = raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      value = JSON.parse(raw);
    } catch {
      value = {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const specs = {};
  for (const key of SPEC_STRING_KEYS) {
    if (typeof value[key] === "string" && value[key].trim()) specs[key] = value[key].trim().slice(0, 120);
  }
  for (const key of SPEC_NUMBER_KEYS) {
    const n = Number(value[key]);
    if (Number.isFinite(n) && n > 0) specs[key] = n;
  }
  for (const key of SPEC_NUMBER_LIST_KEYS) {
    const list = Array.isArray(value[key])
      ? value[key]
      : typeof value[key] === "string"
        ? value[key].split(/[\n,]+/)
        : [];
    const numbers = list.map(Number).filter((n) => Number.isFinite(n) && n > 0).slice(0, 8);
    if (numbers.length) specs[key] = numbers;
  }
  for (const key of SPEC_BOOL_KEYS) {
    if (value[key] === true || value[key] === "true") specs[key] = true;
    else if (value[key] === false || value[key] === "false") specs[key] = false;
  }
  const features = Array.isArray(value.specialFeatures)
    ? value.specialFeatures
    : typeof value.specialFeatures === "string"
      ? value.specialFeatures.split(/[\n,]+/)
      : [];
  const cleaned = features.map((s) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 20);
  if (cleaned.length) specs.specialFeatures = cleaned;
  return specs;
};

const PLACEMENTS = ["hero", "featured", "bestseller", "deal"];

const parseDealEndsAt = (raw) => {
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) fail(messages.product.dealEndInvalid, BAD_REQUEST);
  return date;
};

const parseDiscount = (body) => {
  const type = ["percent", "flat"].includes(body.discountType) ? body.discountType : null;
  if (!type) return { type: null, value: 0, startsAt: null, endsAt: null };
  const value = Number(body.discountValue);
  if (!Number.isFinite(value) || value <= 0) fail(messages.product.discountValuePositive, BAD_REQUEST);
  if (type === "percent" && value > 100) fail(messages.product.discountPercentMax, BAD_REQUEST);
  const read = (raw, label) => {
    if (!raw) return null;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) fail(messages.product.dateInvalid(label), BAD_REQUEST);
    return date;
  };
  const startsAt = read(body.discountStartsAt, "Discount start date");
  const endsAt = read(body.discountEndsAt, "Discount end date");
  if (startsAt && endsAt && endsAt <= startsAt) fail(messages.product.discountDatesOrder, BAD_REQUEST);
  return { type, value, startsAt, endsAt };
};

const discard = (images) =>
  Promise.all(images.map((image) => imageStore.remove(image.publicId).catch(() => {})));

const saveFiles = async (files = []) => {
  const results = await Promise.allSettled(
    files.map((file) =>
      imageStore.save({ buffer: file.buffer, mimetype: file.mimetype }),
    ),
  );
  const failed = results.find((result) => result.status === "rejected");
  if (failed) {
    await discard(
      results.filter((result) => result.status === "fulfilled").map((result) => result.value),
    );
    throw failed.reason;
  }
  return results.map((result) => result.value);
};

const listProducts = async ({ search = "", page = 1, limit = 10, status = "active", category = "", stockMode = "" } = {}) => {
  const filter = { mergedInto: null };
  if (status === "deleted") filter.status = "deleted";
  else if (status === "unlisted") filter.status = "unlisted";
  else if (status !== "all") filter.status = { $in: ["active", "unlisted"] };

  const term = String(search ?? "").trim();
  if (term) filter.name = new RegExp(escapeRx(term), "i");
  if (/^[0-9a-fA-F]{24}$/.test(String(category))) filter.category = category;
  if (stockMode === "low") filter.stock = { $gte: 1, $lte: 5 };
  else if (stockMode === "out") filter.stock = 0;
  else if (stockMode === "in") filter.stock = { $gte: 1 };

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [products, total, deals, lowStock] = await Promise.all([
    Product.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Product.countDocuments(filter),
    Product.find({ status: "active", homePlacement: "deal" }).select("name dealEndsAt").sort({ dealEndsAt: 1, createdAt: -1 }).limit(100),
    Product.find({ status: "active", stock: { $lte: 5 } }).select("name stock").sort({ stock: 1, name: 1 }).limit(6),
  ]);

  await variantService.attach(products, false);

  const categoryIds = [...new Set(products.map((p) => String(p.category)).filter(Boolean))];
  const categories = await Category.find({ _id: { $in: categoryIds } }).select("name");
  const categoryNames = new Map(categories.map((c) => [String(c._id), c.name]));

  return {
    products: products.map((product) => ({
      ...productView(product),
      categoryName: categoryNames.get(String(product.category)) || "No category",
    })),
    dealNames: deals.map((d) => d.name),
    lowStock: lowStock.map((d) => ({ name: d.name, stock: d.stock })),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};

const createProduct = async (body, files) => {
  const slug = slugify(body.slug || body.name);
  if (await Product.exists({ slug })) fail(messages.product.alreadyExists, CONFLICT);

  const category = await Category.findById(body.category);
  if (!category || category.status !== "active") fail(messages.product.chooseActiveCategory, BAD_REQUEST);

  const added = await saveFiles(files);
  const images = [...parseImages(body.images), ...added];
  if (images.length < 3 || images.length > 10) {
    await discard(added);
    fail(messages.validation.productImages, BAD_REQUEST);
  }

  const product = await Product.create({
    name: String(body.name).trim(),
    slug,
    description: String(body.description ?? "").trim(),
    brand: String(body.brand ?? "").trim(),
    category: category._id,
    images,
    mrp: Number(body.mrp),
    price: Number(body.price),
    stock: Number(body.stock),
    highlights: parseHighlights(body.highlights),
    specs: parseSpecs(body.specs),
    codEligible:
      body.codEligible === undefined ||
      body.codEligible === "" ||
      body.codEligible === true ||
      body.codEligible === "true",
    discount: parseDiscount(body),
    homePlacement: PLACEMENTS.includes(body.homePlacement) ? body.homePlacement : "none",
    dealEndsAt: PLACEMENTS.includes(body.homePlacement) && body.homePlacement === "deal" ? parseDealEndsAt(body.dealEndsAt) : null,
  });
  await variantService.ensureDefault(product);
  await variantService.attach(product, false);
  return productView(product);
};

const updateProduct = async (id, body, files) => {
  const product = await Product.findById(id);
  if (!product) fail(messages.common.productNotFound, NOT_FOUND);

  const slug = slugify(body.slug || body.name);
  const clash = await Product.exists({ _id: { $ne: product._id }, slug });
  if (clash) fail(messages.product.alreadyExists, CONFLICT);

  const category = await Category.findById(body.category);
  if (!category || category.status !== "active") fail(messages.product.chooseActiveCategory, BAD_REQUEST);

  const owned = new Map();
  for (const image of product.images || []) {
    const publicId = image?.publicId?.trim();
    if (publicId && !owned.has(publicId))
      owned.set(publicId, { url: image.url, publicId });
  }
  // Only images already stored on this product may be sent back as kept; new
  // files arrive through the upload middleware.
  const seen = new Set();
  const kept = [];
  for (const image of parseImages(body.images)) {
    const stored = owned.get(image.publicId);
    if (!stored || seen.has(image.publicId)) continue;
    seen.add(image.publicId);
    kept.push(stored);
  }
  const added = await saveFiles(files);
  const images = [...kept, ...added];
  if (images.length < 3 || images.length > 10) {
    await discard(added);
    fail(messages.validation.productImages, BAD_REQUEST);
  }

  const keptIds = new Set(kept.map((image) => image.publicId));
  const removed = [...owned.keys()].filter((publicId) => !keptIds.has(publicId));

  product.name = String(body.name).trim();
  product.slug = slug;
  product.description = String(body.description ?? "").trim();
  product.brand = String(body.brand ?? "").trim();
  product.category = category._id;
  product.images = images;
  product.mrp = Number(body.mrp);
  product.price = Number(body.price);
  product.stock = Number(body.stock);
  product.highlights = parseHighlights(body.highlights);
  if (body.specs !== undefined) product.specs = parseSpecs(body.specs);
  if (body.codEligible !== undefined && body.codEligible !== "")
    product.codEligible = body.codEligible === true || body.codEligible === "true";
  product.discount = parseDiscount(body);
  product.homePlacement = PLACEMENTS.includes(body.homePlacement) ? body.homePlacement : "none";
  product.dealEndsAt = product.homePlacement === "deal" ? parseDealEndsAt(body.dealEndsAt) : null;
  await product.save();

  await variantService.applyProductFields(product);
  await variantService.syncProduct(product._id);
  const fresh = await Product.findById(product._id);
  await variantService.attach(fresh, false);

  // A variant or another product may still point at the same object; deleting
  // the file would break it wherever it appears.
  if (removed.length) {
    const [stillUsedByVariant, stillUsedByProduct] = await Promise.all([
      Variant.distinct("images.publicId", { "images.publicId": { $in: removed } }),
      Product.distinct("images.publicId", {
        _id: { $ne: product._id },
        "images.publicId": { $in: removed },
      }),
    ]);
    const stillUsed = new Set([...stillUsedByVariant, ...stillUsedByProduct]);
    await Promise.all(
      removed
        .filter((publicId) => !stillUsed.has(publicId))
        .map((publicId) => imageStore.remove(publicId).catch(() => {})),
    );
  }
  return productView(fresh);
};

const setStatus = async (id, status) => {
  if (!["active", "unlisted", "deleted"].includes(status)) fail(messages.common.invalidStatus, BAD_REQUEST);
  const product = await Product.findById(id);
  if (!product) fail(messages.common.productNotFound, NOT_FOUND);
  product.status = status;
  await product.save();
  await variantService.attach(product, false);
  return productView(product);
};

// Stock lives on the option for variant products, so a product-level edit has to
// move the one option with it and refuse when there are several.
const setStock = async (id, value) => {
  const stock = Number(value);
  if (!Number.isInteger(stock) || stock < 0)
    fail(messages.validation.stockWhole, BAD_REQUEST);

  const product = await Product.findById(id);
  if (!product) fail(messages.common.productNotFound, NOT_FOUND);

  const variants = await Variant.find({ product: product._id, status: "active" });
  if (variants.length > 1) {
    fail(messages.product.severalOptionsStock, CONFLICT);
  }
  if (variants.length === 1) {
    variants[0].stock = stock;
    await variants[0].save();
  }
  product.stock = stock;
  await product.save();

  await variantService.attach(product, false);
  return withCategoryName(product);
};

// Option stock moves one option at a time; the product total follows it.
const setVariantStock = async (id, variantId, value) => {
  const stock = Number(value);
  if (!Number.isInteger(stock) || stock < 0)
    fail(messages.validation.stockWhole, BAD_REQUEST);

  const product = await Product.findById(id);
  if (!product) fail(messages.common.productNotFound, NOT_FOUND);

  const variant = await Variant.findOne({ _id: variantId, product: product._id });
  if (!variant) fail(messages.common.optionNotFound, NOT_FOUND);

  variant.stock = stock;
  await variant.save();
  await variantService.syncProduct(product._id);

  const fresh = await Product.findById(product._id);
  await variantService.attach(fresh, false);
  return withCategoryName(fresh);
};

const replaceVariants = async (id, rows) => variantService.replaceVariants(id, rows);
const addVariantImages = async (id, variantId, files) =>
  variantService.addVariantImages(id, variantId, files);
const removeVariantImage = async (id, variantId, publicId) =>
  variantService.removeVariantImage(id, variantId, publicId);

const withCategoryName = async (product) => {
  const category = await Category.findById(product.category).select("name");
  return { ...productView(product), categoryName: category?.name || "No category" };
};

const getProduct = async (id) => {
  const product = await Product.findById(id);
  if (!product) fail(messages.common.productNotFound, NOT_FOUND);
  await variantService.attach(product, false);
  return withCategoryName(product);
};

module.exports = {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  replaceVariants,
  addVariantImages,
  removeVariantImage,
  setStatus,
  setStock,
  setVariantStock,
  deleteProduct: (id) => setStatus(id, "deleted"),
  restoreProduct: (id) => setStatus(id, "active"),
};
