const User = require("../models/userModel");
const ReferralReward = require("../models/referralRewardModel");
const WalletTransaction = require("../models/walletTransactionModel");
const { BAD_REQUEST, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

// Both helpers run inside the caller's transaction so a failed order write
// rolls the balance and ledger back together.
const credit = async ({
  userId,
  amount,
  reason,
  orderRef = "",
  note = "",
  key,
  session,
}) => {
  if (!Number.isSafeInteger(amount) || amount <= 0) fail(messages.wallet.invalidAmount, BAD_REQUEST);
  const user = await User.findOneAndUpdate(
    { _id: userId },
    { $inc: { walletBalance: amount } },
    { returnDocument: "after", session },
  );
  if (!user) fail(messages.auth.userNoLongerExists, NOT_FOUND);
  await WalletTransaction.create(
    [
      {
        user: userId,
        type: "credit",
        amount,
        balanceAfter: user.walletBalance,
        reason,
        orderRef,
        note,
        key,
      },
    ],
    { session },
  );
  return user.walletBalance;
};

const debit = async ({
  userId,
  amount,
  reason,
  orderRef = "",
  note = "",
  key,
  session,
  allowNegative = false,
}) => {
  if (!Number.isSafeInteger(amount) || amount <= 0) fail(messages.wallet.invalidAmount, BAD_REQUEST);
  const user = await User.findOneAndUpdate(
    allowNegative
      ? { _id: userId }
      : { _id: userId, walletBalance: { $gte: amount } },
    { $inc: { walletBalance: -amount } },
    { returnDocument: "after", session },
  );
  if (!user) {
    if (allowNegative) fail(messages.auth.userNoLongerExists, NOT_FOUND);
    fail(messages.wallet.insufficient, BAD_REQUEST);
  }
  await WalletTransaction.create(
    [
      {
        user: userId,
        type: "debit",
        amount,
        balanceAfter: user.walletBalance,
        reason,
        orderRef,
        note,
        key,
      },
    ],
    { session },
  );
  return user.walletBalance;
};

const summary = async (userId, { limit = 50 } = {}) => {
  if (!(await User.exists({ _id: userId }))) fail(messages.auth.userNoLongerExists, NOT_FOUND);
  // Lazy release before reading so due referral rewards are part of the
  // balance the shopper sees. Required inside the call: the reward service
  // credits through this module.
  const { releaseDueReferralRewards } = require("./referralRewardService");
  await releaseDueReferralRewards(new Date(), { userId });
  const user = await User.findById(userId).select("walletBalance");
  if (!user) fail(messages.auth.userNoLongerExists, NOT_FOUND);
  const [transactions, pending] = await Promise.all([
    WalletTransaction.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(Math.min(Math.max(Number(limit) || 50, 1), 100)),
    ReferralReward.find({ user: userId, status: "pending" })
      .sort({ createdAt: -1 })
      .lean(),
  ]);
  return {
    balance: user.walletBalance || 0,
    pendingReferralTotal: pending.reduce((sum, row) => sum + (row.amount || 0), 0),
    pendingReferrals: pending.map((row) => ({
      id: String(row._id),
      amount: row.amount,
      title: row.title || "",
      orderRef: row.orderRef,
      releaseAt: row.releaseAt || null,
      createdAt: row.createdAt,
    })),
    transactions: transactions.map((entry) => ({
      id: String(entry._id),
      type: entry.type,
      amount: entry.amount,
      balanceAfter: entry.balanceAfter,
      reason: entry.reason,
      orderRef: entry.orderRef,
      note: entry.note,
      createdAt: entry.createdAt,
    })),
  };
};

module.exports = { credit, debit, summary };
