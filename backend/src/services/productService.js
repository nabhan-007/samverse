const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const imageStore = require("../utils/imageStore");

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

const productView = (product) => ({
  _id: product._id,
  name: product.name,
  slug: product.slug,
  description: product.description,
  brand: product.brand,
  category: product.category,
  images: product.images,
  mrp: product.mrp,
  price: product.price,
  discountPercent: product.mrp ? Math.round(((product.mrp - product.price) / product.mrp) * 100) : 0,
  stock: product.stock,
  highlights: product.highlights,
  rating: product.rating,
  status: product.status,
  codEligible: product.codEligible !== false,
  homePlacement: product.homePlacement || "none",
  dealEndsAt: product.dealEndsAt || null,
  createdAt: product.createdAt,
});

const parseImages = (raw) => {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((item) => item && typeof item.url === "string" && typeof item.publicId === "string")
      .map((item) => ({ url: item.url, publicId: item.publicId }));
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
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
};

const PLACEMENTS = ["hero", "featured", "bestseller", "deal"];

const parseDealEndsAt = (raw) => {
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) fail("Deal end date is invalid", 400);
  return date;
};

const saveFiles = (files = []) =>
  Promise.all(
    files.map((file) =>
      imageStore.save({ buffer: file.buffer, mimetype: file.mimetype }),
    ),
  );

const discard = (images) =>
  Promise.all(images.map((image) => imageStore.remove(image.publicId).catch(() => {})));

const listProducts = async ({ search = "", page = 1, limit = 10, status = "active" } = {}) => {
  const filter = {};
  if (status !== "all") filter.status = status === "deleted" ? "deleted" : "active";

  const term = String(search ?? "").trim();
  if (term) filter.name = new RegExp(escapeRx(term), "i");

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Product.countDocuments(filter),
  ]);

  return {
    products: products.map(productView),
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
  if (await Product.exists({ slug })) fail("That product already exists", 409);

  const category = await Category.findById(body.category);
  if (!category || category.status !== "active") fail("Choose an active category", 400);

  const added = await saveFiles(files);
  const images = [...parseImages(body.images), ...added];
  if (images.length < 3 || images.length > 10) {
    await discard(added);
    fail("A product needs between 3 and 10 images", 400);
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
    codEligible: body.codEligible === true || body.codEligible === "true",
    homePlacement: PLACEMENTS.includes(body.homePlacement) ? body.homePlacement : "none",
    dealEndsAt: PLACEMENTS.includes(body.homePlacement) && body.homePlacement === "deal" ? parseDealEndsAt(body.dealEndsAt) : null,
  });
  return productView(product);
};

const updateProduct = async (id, body, files) => {
  const product = await Product.findById(id);
  if (!product) fail("Product not found", 404);

  const slug = slugify(body.slug || body.name);
  const clash = await Product.exists({ _id: { $ne: product._id }, slug });
  if (clash) fail("That product already exists", 409);

  const category = await Category.findById(body.category);
  if (!category || category.status !== "active") fail("Choose an active category", 400);

  const kept = parseImages(body.images);
  const added = await saveFiles(files);
  const images = [...kept, ...added];
  if (images.length < 3 || images.length > 10) {
    await discard(added);
    fail("A product needs between 3 and 10 images", 400);
  }

  const removed = product.images
    .map((image) => image.publicId)
    .filter((publicId) => !kept.some((image) => image.publicId === publicId));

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
  product.codEligible = body.codEligible === true || body.codEligible === "true";
  product.homePlacement = PLACEMENTS.includes(body.homePlacement) ? body.homePlacement : "none";
  product.dealEndsAt = product.homePlacement === "deal" ? parseDealEndsAt(body.dealEndsAt) : null;
  await product.save();

  await Promise.all(removed.map((publicId) => imageStore.remove(publicId).catch(() => {})));
  return productView(product);
};

const setStatus = async (id, status) => {
  const product = await Product.findById(id);
  if (!product) fail("Product not found", 404);
  product.status = status;
  await product.save();
  return productView(product);
};

module.exports = {
  listProducts,
  createProduct,
  updateProduct,
  deleteProduct: (id) => setStatus(id, "deleted"),
  restoreProduct: (id) => setStatus(id, "active"),
};
