const Product = require("../models/productModel");
const Category = require("../models/categoryModel");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const productView = (product) => ({
  _id: product._id,
  name: product.name,
  slug: product.slug,
  description: product.description,
  brand: product.brand,
  category: product.category?._id || product.category,
  categoryName: product.category?.name || "",
  images: product.images,
  mrp: product.mrp,
  price: product.price,
  discountPercent: product.mrp
    ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
    : 0,
  stock: product.stock,
  highlights: product.highlights,
  rating: product.rating,
  createdAt: product.createdAt,
});

const listCategories = async () => {
  const categories = await Category.find({ status: "active" })
    .select("name slug")
    .sort({ name: 1 });
  return categories;
};

const listProducts = async ({
  search = "",
  page = 1,
  limit = 12,
  sort = "latest",
  category = "",
  minPrice,
  maxPrice,
} = {}) => {
  const filter = { status: "active" };

  const term = String(search ?? "").trim();
  if (term) filter.name = new RegExp(escapeRx(term), "i");

  if (category && /^[0-9a-fA-F]{24}$/.test(String(category)))
    filter.category = category;

  const min = Number(minPrice);
  const max = Number(maxPrice);
  if (Number.isFinite(min) && min > 0) filter.price = { $gte: min };
  if (Number.isFinite(max) && max > 0)
    filter.price = { ...(filter.price || {}), $lte: max };

  const sortMap = {
    latest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    name_asc: { name: 1 },
    name_desc: { name: -1 },
  };

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 12, 1), 50);

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate("category", "name slug")
      .sort(sortMap[sort] || sortMap.latest)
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

const getProduct = async (id) => {
  const product = await Product.findOne({ _id: id, status: "active" }).populate(
    "category",
    "name slug",
  );
  if (!product) fail("Product not found", 404);

  const related = await Product.find({
    status: "active",
    category: product.category?._id || product.category,
    _id: { $ne: product._id },
  })
    .populate("category", "name slug")
    .sort({ createdAt: -1 })
    .limit(4);

  return { product: productView(product), related: related.map(productView) };
};

module.exports = { listProducts, listCategories, getProduct };
