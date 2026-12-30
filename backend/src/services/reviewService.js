const mongoose = require("mongoose");
const Review = require("../models/reviewModel");
const Product = require("../models/productModel");
const User = require("../models/userModel");
const Order = require("../models/orderModel");
const imageStore = require("../utils/imageStore");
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

const reviewView = (review, verifiedBuyer = false, userId = null) => ({
  _id: review._id,
  productId: review.product?._id || review.product,
  productName: review.product?.name || "",
  user: review.user?._id || review.user,
  userName: review.user?.name || messages.review.guestName,
  userAvatar: review.user?.avatar?.url || null,
  rating: review.rating,
  title: review.title,
  body: review.body,
  images: review.images || [],
  helpfulCount: (review.helpfulBy || []).length,
  helpfulByMe: userId ? (review.helpfulBy || []).some((id) => String(id) === String(userId)) : false,
  status: review.status,
  verifiedBuyer,
  createdAt: review.createdAt,
});

const recalcRating = async (productId, session = null) => {
  const query = Review.aggregate([
    { $match: { product: productId, status: "approved" } },
    {
      $group: {
        _id: "$product",
        average: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]);
  if (session) query.session(session);
  const [stats] = await query;
  await Product.findByIdAndUpdate(
    productId,
    {
      "rating.average": stats ? Math.round(stats.average * 10) / 10 : 0,
      "rating.count": stats ? stats.count : 0,
    },
    session ? { session } : undefined,
  );
};

const listForProduct = async (productId, userId = null) => {
  const pid = mongoose.Types.ObjectId.isValid(productId) ? new mongoose.Types.ObjectId(productId) : productId;
  const [reviews, rows] = await Promise.all([
    Review.find({ product: pid, status: "approved" })
      .populate("user", "name avatar")
      .sort({ createdAt: -1 })
      .limit(50),
    Review.aggregate([
      { $match: { product: pid, status: "approved" } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) distribution[row._id] = row.count;

  // A review can outlive its account (direct DB deletes skip deleteUser's
  // cleanup). Skipping the missing reviewer keeps "null" out of the ObjectId query.
  const reviewerIds = [
    ...new Set(reviews.map((r) => r.user?._id).filter(Boolean).map(String)),
  ];
  // distinct returns only reviewer ids instead of hydrating every matching order.
  const orderUsers = reviewerIds.length
    ? await Order.distinct("user", {
        user: { $in: reviewerIds },
        // The reviewed product must have a line that is still a kept purchase;
        // a cancelled/returned line in another line's order does not count.
        items: {
          $elemMatch: { product: pid, status: { $nin: ["cancelled", "returned"] } },
        },
        status: { $nin: ["cancelled", "returned"] },
      })
    : [];
  const verified = new Set(orderUsers.map(String));

  return {
    reviews: reviews.map((r) =>
      reviewView(r, verified.has(String(r.user?._id || "")), userId),
    ),
    distribution,
  };
};

const create = async (userId, { productId, rating, title, body, files = [] }) => {
  const product = await Product.findById(productId);
  if (!product || product.status !== "active")
    fail(messages.review.notAvailableForReview, NOT_FOUND);

  if (await Review.exists({ product: productId, user: userId }))
    fail(messages.review.alreadyReviewed, CONFLICT);

  const saved = files.length
    ? await Promise.all(files.slice(0, 3).map((file) => imageStore.save({ buffer: file.buffer, mimetype: file.mimetype })))
    : [];

  let review;
  try {
    review = await Review.create({
      product: productId,
      user: userId,
      rating: Number(rating),
      title: String(title || "").trim(),
      body: String(body).trim(),
      images: saved,
      status: "approved",
    });
  } catch (err) {
    await Promise.all(saved.map((img) => imageStore.remove(img.publicId).catch(() => {})));
    throw err;
  }
  await recalcRating(product._id);
  return reviewView(review);
};

const toggleHelpful = async (userId, reviewId) => {
  const review = await Review.findById(reviewId).select("user status");
  if (!review || review.status !== "approved") fail(messages.common.reviewNotFound, NOT_FOUND);
  if (String(review.user) === String(userId)) fail(messages.review.ownHelpful, BAD_REQUEST);

  // One atomic pipeline update: parallel clicks can neither duplicate the
  // voter nor lose another user's vote.
  const voter = new mongoose.Types.ObjectId(userId);
  const updated = await Review.findOneAndUpdate(
    { _id: reviewId, status: "approved" },
    [
      {
        $set: {
          helpfulBy: {
            $cond: [
              { $in: [voter, { $ifNull: ["$helpfulBy", []] }] },
              {
                $filter: {
                  input: "$helpfulBy",
                  as: "id",
                  cond: { $ne: ["$$id", voter] },
                },
              },
              { $concatArrays: [{ $ifNull: ["$helpfulBy", []] }, [voter]] },
            ],
          },
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true },
  );
  if (!updated) fail(messages.common.reviewNotFound, NOT_FOUND);
  const helpfulBy = updated.helpfulBy || [];
  return {
    reviewId: updated._id,
    helpfulCount: helpfulBy.length,
    helpfulByMe: helpfulBy.some((id) => String(id) === String(userId)),
  };
};

const listForAdmin = async ({ status = "approved", page = 1, limit = 10, search = "" } = {}) => {
  const filter = {};
  if (status !== "all") filter.status = status;
  const term = String(search ?? "").trim();
  if (term) {
    const rx = new RegExp(escapeRx(term), "i");
    const [users, products] = await Promise.all([
      User.find({ name: rx }).select("_id").limit(500),
      Product.find({ name: rx }).select("_id").limit(500),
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
  if (!review) fail(messages.common.reviewNotFound, NOT_FOUND);
  review.status = status;
  await review.save();
  await recalcRating(review.product);
  return reviewView(await Review.findById(id).populate("product", "name").populate("user", "name avatar"));
};

module.exports = { listForProduct, create, toggleHelpful, listForAdmin, moderate, recalcRating };
