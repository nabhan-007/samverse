const Category = require("../models/categoryModel");
const Product = require("../models/productModel");
const {
  BAD_REQUEST,
  CONFLICT,
  FORBIDDEN,
  NOT_FOUND,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const categoryView = (category, productCount) => ({
  _id: category._id,
  name: category.name,
  slug: category.slug,
  isSystem: category.isSystem,
  status: category.status,
  productCount: productCount ?? category.productCount ?? 0,
  createdAt: category.createdAt,
});

const slugify = (name) =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const uncategorized = async () => {
  let row = await Category.findOne({ slug: "uncategorized" });
  if (!row)
    row = await Category.create({
      name: "Uncategorized",
      slug: "uncategorized",
      isSystem: true,
      status: "active",
    });
  return row;
};

const listCategories = async ({
  search = "",
  page = 1,
  limit = 10,
  status = "active",
} = {}) => {
  const filter = {};
  if (status === "deleted") filter.status = "deleted";
  else if (status === "active") filter.status = { $in: ["active", "unlisted"] };
  else if (status !== "all") filter.status = "active";

  const term = String(search ?? "").trim();
  if (term) filter.name = new RegExp(escapeRx(term), "i");

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [categories, total] = await Promise.all([
    Category.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Category.countDocuments(filter),
  ]);

  const counts = await Product.aggregate([
    { $match: { category: { $in: categories.map((c) => c._id) }, status: "active" } },
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map((row) => [String(row._id), row.count]));

  return {
    categories: categories.map((category) => categoryView(category, countById.get(String(category._id)) || 0)),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};

const createCategory = async ({ name, slug }) => {
  const finalSlug = slugify(slug || name);
  if (await Category.exists({ slug: finalSlug }))
    fail(messages.category.alreadyExists, CONFLICT);
  if (await Category.exists({ name: String(name).trim() }))
    fail(messages.category.alreadyExists, CONFLICT);

  const category = await Category.create({
    name: String(name).trim(),
    slug: finalSlug,
  });
  return categoryView(category);
};

const updateCategory = async (id, { name, slug }) => {
  const category = await Category.findById(id);
  if (!category) fail(messages.common.categoryNotFound, NOT_FOUND);
  if (category.isSystem) fail(messages.category.uncategorizedRename, FORBIDDEN);

  const finalSlug = slugify(slug || name);
  const clash = await Category.exists({
    _id: { $ne: category._id },
    $or: [{ slug: finalSlug }, { name: String(name).trim() }],
  });
  if (clash) fail(messages.category.alreadyExists, CONFLICT);

  category.name = String(name).trim();
  category.slug = finalSlug;
  await category.save();
  return categoryView(category);
};

const deleteCategory = async (id) => {
  const category = await Category.findById(id);
  if (!category) fail(messages.common.categoryNotFound, NOT_FOUND);
  if (category.isSystem) fail(messages.category.uncategorizedDelete, FORBIDDEN);

  category.status = "deleted";
  await category.save();

  const fallback = await uncategorized();
  const moved = await Product.updateMany(
    { category: category._id },
    { $set: { category: fallback._id } },
  );

  return { ...categoryView(category), movedProducts: moved.modifiedCount };
};

const restoreCategory = async (id) => {
  const category = await Category.findById(id);
  if (!category) fail(messages.common.categoryNotFound, NOT_FOUND);
  category.status = "active";
  await category.save();
  return categoryView(category);
};

const setCategoryStatus = async (id, status) => {
  if (!["active", "unlisted"].includes(status)) fail(messages.common.invalidStatus, BAD_REQUEST);
  const category = await Category.findById(id);
  if (!category) fail(messages.common.categoryNotFound, NOT_FOUND);
  if (category.isSystem) fail(messages.category.uncategorizedBlock, FORBIDDEN);
  category.status = status;
  await category.save();
  return categoryView(category);
};

module.exports = {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  restoreCategory,
  setCategoryStatus,
  uncategorized,
};
