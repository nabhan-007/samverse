const mongoose = require("mongoose");
const ReferralReward = require("../models/referralRewardModel");
const Offer = require("../models/offerModel");
const Order = require("../models/orderModel");
const User = require("../models/userModel");
const WalletTransaction = require("../models/walletTransactionModel");
const offerService = require("./offerService");
const walletService = require("./walletService");
const { netRealized } = require("../utils/orderAmounts");
const { returnWindowDays } = require("../utils/returnWindow");

const DAY_MS = 24 * 60 * 60 * 1000;
const SETTLED_ORDER = ["cancelled", "returned"];

// A return is open while the shopper waits for an admin decision; approved
// returns are terminal (line returned, refund credited).
const hasOpenReturn = (order) =>
  (order.items || []).some(
    (item) => item.status === "return_requested" || item.returnStatus === "requested",
  );
const hasActiveItem = (order) => (order.items || []).some((item) => item.status === "active");

// Promises the referral reward on the first order with a positive total.
// Runs inside the checkout transaction; the wallet is only credited later by
// releaseDueReferralRewards once the order is delivered and the window closes.
const createPendingReward = async (userId, { session, orderRef } = {}) => {
  if (typeof orderRef !== "string" || !orderRef.trim())
    throw new Error("referral reward requires an orderRef");
  orderRef = orderRef.trim();

  const userQuery = User.findById(userId).select("referralOffer referralCode");
  if (session) userQuery.session(session);
  const user = await userQuery;
  if (!user || !user.referralOffer || !user.referralCode) return null;

  // A legacy signup credit stops the reward without touching its ledger row.
  const existingQuery = WalletTransaction.findOne({
    user: userId,
    reason: "referral_reward",
  }).select("_id");
  if (session) existingQuery.session(session);
  const existing = await existingQuery;
  if (existing) {
    await User.updateOne({ _id: userId }, { $set: { referralOffer: null } }, { session });
    return null;
  }

  const activeQuery = ReferralReward.findOne({
    user: userId,
    status: { $in: ["pending", "released"] },
  }).select("_id");
  if (session) activeQuery.session(session);
  if (await activeQuery) {
    await User.updateOne({ _id: userId }, { $set: { referralOffer: null } }, { session });
    return null;
  }

  const offer = await offerService.redeemReferral(user.referralCode, {
    session,
    offerId: user.referralOffer,
  });
  await User.updateOne({ _id: userId }, { $set: { referralOffer: null } }, { session });
  if (!offer) return null;

  const [reward] = await ReferralReward.create(
    [
      {
        user: userId,
        offer: offer._id,
        orderRef,
        amount: offer.value,
        title: offer.title,
        status: "pending",
        releaseAt: null,
      },
    ],
    { session },
  );
  return { id: reward._id, code: offer.code, amount: offer.value };
};

// Delivery starts the return/release clock for the pending reward.
const scheduleRelease = async (orderRef, deliveredAt, session) => {
  const releaseAt = new Date(
    new Date(deliveredAt).getTime() + returnWindowDays() * DAY_MS,
  );
  const updated = await ReferralReward.findOneAndUpdate(
    { orderRef, status: "pending" },
    { $set: { releaseAt } },
    { returnDocument: "after", ...(session ? { session } : {}) },
  );
  return updated ? releaseAt : null;
};

// Undoing a delivery stops a pending release until the order is delivered again.
const clearRelease = async (orderRef, session) => {
  await ReferralReward.updateOne(
    { orderRef, status: "pending" },
    { $set: { releaseAt: null } },
    session ? { session } : {},
  );
};

// Only the caller that actually flips a pending row to cancelled frees the
// offer slot, so a concurrent cancel and release sweep cannot double-decrement.
const cancelReward = async (reward, session) => {
  const cancelled = await ReferralReward.findOneAndUpdate(
    { _id: reward._id, status: "pending" },
    { $set: { status: "cancelled", releaseAt: null } },
    { returnDocument: "after", ...(session ? { session } : {}) },
  );
  if (!cancelled) return null;
  if (cancelled.offer) {
    await Offer.updateOne(
      { _id: cancelled.offer, usedCount: { $gt: 0 } },
      { $inc: { usedCount: -1 } },
      session ? { session } : {},
    );
  }
  return cancelled;
};

const cancelPendingForOrder = async (orderRef, session) => {
  const query = ReferralReward.findOne({ orderRef, status: "pending" });
  if (session) query.session(session);
  const reward = await query;
  if (!reward) return null;
  return cancelReward(reward, session);
};

// True once the order can no longer pay out a referral reward: it was
// cancelled/returned, or no open return remains and nothing of value was kept.
const orderRewardVoided = (order) =>
  SETTLED_ORDER.includes(order.status) ||
  (!hasOpenReturn(order) && (!hasActiveItem(order) || netRealized(order) <= 0));

const reconcilePendingReward = async (order, session) => {
  if (!orderRewardVoided(order)) return null;
  return cancelPendingForOrder(order.orderRef, session);
};

// Releases due pending rewards (or cancels the ones whose order no longer
// qualifies). Request paths pass `userId` so they only touch their own rows;
// the hourly sweep runs unscoped with a batch cap. Pure with respect to `now`
// so tests can drive the clock.
const releaseDueReferralRewards = async (
  now = new Date(),
  { userId = null, limit = null } = {},
) => {
  const filter = { status: "pending", releaseAt: { $ne: null, $lte: now } };
  if (userId) filter.user = userId;
  let query = ReferralReward.find(filter).select("_id").sort({ releaseAt: 1 });
  if (limit) query = query.limit(limit);
  const due = await query.lean();

  let released = 0;
  let cancelled = 0;
  for (const row of due) {
    const session = await mongoose.startSession();
    try {
      const outcome = await session.withTransaction(async () => {
        const reward = await ReferralReward.findById(row._id).session(session);
        if (!reward || reward.status !== "pending") return null;
        if (!reward.releaseAt || reward.releaseAt > now) return null;

        const order = await Order.findOne({ orderRef: reward.orderRef }).session(session);
        if (!order) return null;
        if (orderRewardVoided(order)) {
          return (await cancelReward(reward, session)) ? "cancelled" : null;
        }
        // A return request or an un-delivered order holds the reward; it stays
        // pending and is released on a later run once the hold clears.
        if (order.status !== "delivered" || hasOpenReturn(order)) return null;

        const settled = await ReferralReward.findOneAndUpdate(
          { _id: reward._id, status: "pending" },
          { $set: { status: "released", releasedAt: now } },
          { returnDocument: "after", session },
        );
        if (!settled) return null;
        await walletService.credit({
          userId: reward.user,
          amount: reward.amount,
          reason: "referral_reward",
          orderRef: reward.orderRef,
          note: reward.title,
          key: `referral:${reward.user}`,
          session,
        });
        return "released";
      });
      if (outcome === "released") released += 1;
      else if (outcome === "cancelled") cancelled += 1;
    } finally {
      await session.endSession();
    }
  }
  return { released, cancelled };
};

module.exports = {
  createPendingReward,
  scheduleRelease,
  clearRelease,
  cancelPendingForOrder,
  orderRewardVoided,
  reconcilePendingReward,
  releaseDueReferralRewards,
};
