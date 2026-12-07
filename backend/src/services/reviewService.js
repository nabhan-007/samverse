const Review = require("../models/reviewModel");
const Product = require("../models/productModel");
const User = require("../models/userModel");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const reviewView = (review) => ({
  _id: review._id,
  productId: review.product?._id || review.product,
  productName: review.product?.name || "",
  user: review.user?._id || review.user,
  userName: review.user?.name || "Shopper",
  userAvatar: review.user?.avatar?.url || null,
  rating: review.rating,
  title: review.title,
  body: review.body,
  status: review.status,
  createdAt: review.createdAt,
});

const recalcRating = async (productId) => {
  const [stats] = await Review.aggregate([
    { $match: { product: productId, status: "approved" } },
    {
      $group: {
        _id: "$product",
        average: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]);
  await Product.findByIdAndUpdate(productId, {
    "rating.average": stats ? Math.round(stats.average * 10) / 10 : 0,
    "rating.count": stats ? stats.count : 0,
  });
};

const listForProduct = async (productId) => {
  const reviews = await Review.find({ product: productId, status: "approved" })
    .populate("user", "name avatar")
    .sort({ createdAt: -1 })
    .limit(50);
  return { reviews: reviews.map(reviewView) };
};

const create = async (userId, { productId, rating, title, body }) => {
  const product = await Product.findById(productId);
  if (!product || product.status !== "active")
    fail("This product is not available for review", 404);

  if (await Review.exists({ product: productId, user: userId }))
    fail("You have already reviewed this product", 409);

  const review = await Review.create({
    product: productId,
    user: userId,
    rating: Number(rating),
    title: String(title || "").trim(),
    body: String(body).trim(),
    status: "approved",
  });
  await recalcRating(product._id);
  return reviewView(review);
};

const listForAdmin = async ({ status = "approved", page = 1, limit = 10, search = "" } = {}) => {
  const filter = {};
  if (status !== "all") filter.status = status;
  const term = String(search ?? "").trim();
  if (term) {
    const rx = new RegExp(escapeRx(term), "i");
    const [users, products] = await Promise.all([
      User.find({ name: rx }).select("_id"),
      Product.find({ name: rx }).select("_id"),
    ]);
    filter.$or = [
      { title: rx },
      { body: rx },
      { user: { $in: users.map((u) => u._id) } },
      { product: { $in: products.map((p) => p._id) } },
    ];
  }

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate("product", "name")
      .populate("user", "name avatar")
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Review.countDocuments(filter),
  ]);

  return {
    reviews: reviews.map(reviewView),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};

const moderate = async (id, status) => {
  const review = await Review.findById(id);
  if (!review) fail("Review not found", 404);
  review.status = status;
  await review.save();
  await recalcRating(review.product);
  return reviewView(await Review.findById(id).populate("product", "name").populate("user", "name avatar"));
};

module.exports = { listForProduct, create, listForAdmin, moderate, recalcRating };
