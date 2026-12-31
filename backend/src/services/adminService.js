const mongoose = require("mongoose");
const User = require("../models/userModel");
const Address = require("../models/addressModel");
const Order = require("../models/orderModel");
const Cart = require("../models/cartModel");
const RefreshToken = require("../models/refreshTokenModel");
const Review = require("../models/reviewModel");
const CouponUse = require("../models/couponUseModel");
const Coupon = require("../models/couponModel");
const Offer = require("../models/offerModel");
const WalletTransaction = require("../models/walletTransactionModel");
const ReferralReward = require("../models/referralRewardModel");
const PaymentAttempt = require("../models/paymentAttemptModel");
const OauthCode = require("../models/oauthCodeModel");
const Otp = require("../models/otpModel");
const tokenService = require("./tokenService");
const reviewService = require("./reviewService");
const { normalizePhone } = require("../utils/phone");
const imageStore = require("../utils/imageStore");
const { CONFLICT, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

// everything the admin screens may see, and nothing more (no passwordHash)
const adminUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  provider: user.provider,
  emailVerified: user.emailVerified,
  avatar: user.avatar,
  isBlocked: user.isBlocked,
  createdAt: user.createdAt,
});

const listUsers = async ({
  search = "",
  page = 1,
  limit = 10,
  sort = "latest",
} = {}) => {
  const filter = { role: "user" };
  const term = String(search ?? "").trim();

  if (term) {
    const rx = new RegExp(escapeRx(term), "i");
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  const sortMap = {
    latest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    name: { name: 1 },
  };
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [users, total] = await Promise.all([
    User.find(filter)
      .select("name email phone isBlocked createdAt avatar")
      .sort(sortMap[sort] || sortMap.latest)
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    User.countDocuments(filter),
  ]);

  return {
    users,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};

const getUser = async (id) => {
  const user = await User.findOne({ _id: id, role: "user" }).select(
    "name email phone provider emailVerified avatar isBlocked createdAt",
  );
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);

  const addresses = await Address.find({ userId: user._id }).sort({
    isDefault: -1,
    createdAt: -1,
  });

  return { user: adminUser(user), addresses };
};

const updateUser = async (id, { name, phone }) => {
  const user = await User.findOne({ _id: id, role: "user" });
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);

  user.name = name.trim();
  user.phone = phone ? normalizePhone(phone) : null;
  await user.save();

  return adminUser(user);
};

const setBlocked = async (id, isBlocked) => {
  const user = await User.findOne({ _id: id, role: "user" });
  if (!user) fail(messages.common.userNotFound, NOT_FOUND);
  user.isBlocked = isBlocked;
  await user.save();
  // Revoking on block means an unblock cannot revive a stolen or stale session.
  if (isBlocked) await tokenService.revokeAll(user._id);
  return { id: user._id, isBlocked: user.isBlocked };
};

const deleteUser = async (id) => {
  const session = await mongoose.startSession();
  let user;
  let reviews = [];
  try {
    // Orders are financial records. Deleting the shopper would leave them
    // pointing at nobody, so the admin blocks the account instead.
    await session.withTransaction(async () => {
      const order = await Order.findOne({ user: id }).select("_id").session(session);
      if (order) fail(messages.admin.userHasOrders, CONFLICT);
      const pendingPayment = await PaymentAttempt.findOne({
        user: id,
        $or: [
          { status: { $in: ["processing", "paid", "paid_unplaced"] } },
          { status: "created", mode: { $ne: "simulator" } },
        ],
      })
        .select("_id")
        .session(session);
      if (pendingPayment) fail(messages.admin.userHasPendingPayments, CONFLICT);

      user = await User.findOneAndDelete({ _id: id, role: "user" }).session(session);
      if (!user) fail(messages.common.userNotFound, NOT_FOUND);

      reviews = await Review.find({ user: user._id })
        .select("images product")
        .session(session);
      const couponUses = await CouponUse.aggregate([
        { $match: { user: user._id } },
        { $group: { _id: "$coupon", count: { $sum: 1 } } },
      ]).session(session);

      // The account is gone, so its addresses, cart, sessions, reviews,
      // coupon-use rows, wallet ledger, OTPs, OAuth codes and payment attempts
      // must go with it.
      await Review.deleteMany({ user: user._id }).session(session);
      const productIds = [
        ...new Map(
          reviews
            .filter((review) => review.product)
            .map((review) => [String(review.product), review.product]),
        ).values(),
      ];
      for (const productId of productIds) await reviewService.recalcRating(productId, session);
      await Review.updateMany(
        { helpfulBy: user._id },
        { $pull: { helpfulBy: user._id } },
        { session },
      );
      for (const use of couponUses) {
        const clamped = await Coupon.updateOne(
          { _id: use._id, usedCount: { $lt: use.count } },
          { $set: { usedCount: 0 } },
          { session },
        );
        if (!clamped.matchedCount) {
          await Coupon.updateOne(
            { _id: use._id, usedCount: { $gte: use.count } },
            { $inc: { usedCount: -use.count } },
            { session },
          );
        }
      }
      await CouponUse.deleteMany({ user: user._id }).session(session);
      await Address.deleteMany({ userId: user._id }).session(session);
      await Cart.deleteMany({ user: user._id }).session(session);
      await RefreshToken.deleteMany({ user: user._id }).session(session);
      await WalletTransaction.deleteMany({ user: user._id }).session(session);
      const pendingRewards = await ReferralReward.find({
        user: user._id,
        status: "pending",
      })
        .select("offer")
        .session(session);
      for (const reward of pendingRewards) {
        if (!reward.offer) continue;
        await Offer.updateOne(
          { _id: reward.offer, usedCount: { $gt: 0 } },
          { $inc: { usedCount: -1 } },
          { session },
        );
      }
      await ReferralReward.deleteMany({ user: user._id }).session(session);
      await PaymentAttempt.deleteMany({
        user: user._id,
        $or: [
          { status: { $in: ["failed", "expired"] } },
          { status: "created", mode: "simulator" },
        ],
      }).session(session);
      await OauthCode.deleteMany({ user: user._id }).session(session);
      const otpFilters = [{ "payload.userId": String(user._id) }];
      if (user.email) otpFilters.push({ email: user.email });
      await Otp.deleteMany({ $or: otpFilters }).session(session);
    });
  } finally {
    await session.endSession();
  }

  // Photos live outside Mongo, so remove them only once the rows committed.
  const files = [
    user?.avatar?.publicId,
    ...reviews.flatMap((review) => (review.images || []).map((image) => image.publicId)),
  ].filter(Boolean);
  for (const file of files) await imageStore.remove(file).catch(() => {});

  return { id: user._id };
};

module.exports = { listUsers, getUser, updateUser, setBlocked, deleteUser };
