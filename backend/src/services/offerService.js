const crypto = require("crypto");
const Offer = require("../models/offerModel");
const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const User = require("../models/userModel");
const WalletTransaction = require("../models/walletTransactionModel");
const walletService = require("./walletService");
const { BAD_REQUEST, CONFLICT, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");
const { zonedTime } = require("../utils/zonedTime");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const REFERRAL_CODE = /^[A-Z0-9-]{4,24}$/;
const REFERRAL_INPUT = /^[A-Za-z0-9-]{4,64}$/;
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REFERRAL_REWARD = 5000;

const liveWindow = (now) => [
  { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
  { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
];

const statusOf = (offer, now = new Date()) => {
  if (!offer.isActive) return "inactive";
  if (offer.startsAt && new Date(offer.startsAt) > now) return "scheduled";
  if (offer.endsAt && new Date(offer.endsAt) <= now) return "expired";
  return "live";
};

// Live product/category offers are loaded once per request and resolved per
// product, alongside the product's own sale discount.
const context = async (now = new Date(), session = null) => {
  const query = Offer.find({
    scope: { $in: ["product", "category"] },
    isActive: true,
    $and: liveWindow(now),
  })
    .select("scope product category type value startsAt endsAt")
    .sort({ createdAt: 1, _id: 1 });
  if (session) query.session(session);
  const rows = await query.lean();

  const byProduct = new Map();
  const byCategory = new Map();
  for (const row of rows) {
    const target = row.scope === "product" ? byProduct : byCategory;
    const key = String(row.scope === "product" ? row.product : row.category);
    if (!target.has(key)) target.set(key, []);
    target.get(key).push({
      type: row.type,
      value: row.value,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
    });
  }

  return {
    now,
    byProduct,
    byCategory,
    discountsFor(product) {
      if (!product) return [];
      const categoryId = product.category?._id ?? product.category;
      return [
        product.discount,
        ...(byProduct.get(String(product._id)) || []),
        ...(byCategory.get(String(categoryId || "")) || []),
      ];
    },
  };
};

const toRef = (value) => {
  if (!value) return null;
  if (typeof value === "object" && value.name) {
    return { _id: String(value._id), name: value.name };
  }
  return { _id: String(value._id ?? value), name: "" };
};

const adminView = (offer, now = new Date()) => {
  const row = offer.toObject ? offer.toObject() : offer;
  return {
    _id: row._id,
    title: row.title,
    description: row.description || "",
    scope: row.scope,
    type: row.type,
    value: row.value,
    product: toRef(row.product),
    category: toRef(row.category),
    startsAt: row.startsAt || null,
    endsAt: row.endsAt || null,
    isActive: Boolean(row.isActive),
    code: row.code || "",
    token: row.token || "",
    maxUses: row.maxUses ?? null,
    usedCount: row.usedCount || 0,
    status: statusOf(row, now),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

const populated = (id) =>
  Offer.findById(id).populate("product", "name").populate("category", "name slug");

// A date-only value means the whole storefront day (REPORT_TZ): starts begin
// at midnight, ends stay live through 23:59:59.999, matching coupon expiry.
const readDate = (value, endOfDay = false) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" && !(value instanceof Date))
    fail(messages.validation.dateInvalid, BAD_REQUEST);
  const raw = typeof value === "string" ? value.trim() : value;
  if (typeof raw === "string" && DATE_ONLY.test(raw)) {
    const [year, month, day] = raw.split("-").map(Number);
    const local = endOfDay
      ? zonedTime(year, month, day, undefined, 23, 59, 59, 999)
      : zonedTime(year, month, day);
    if (Number.isNaN(local.getTime())) fail(messages.validation.dateInvalid, BAD_REQUEST);
    return local;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) fail(messages.validation.dateInvalid, BAD_REQUEST);
  return date;
};

const newReferralCredentials = async () => {
  for (let i = 0; i < 5; i += 1) {
    const code = `REF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    if (!(await Offer.exists({ code }))) {
      return { code, token: crypto.randomBytes(16).toString("hex") };
    }
  }
  return {
    code: `REF-${Date.now().toString(36).toUpperCase()}`,
    token: crypto.randomBytes(16).toString("hex"),
  };
};

// Partial updates merge against the stored offer first, so a PATCH that only
// changes one field is validated with the real scope, window and type.
const normalize = async (body = {}, existing = null) => {
  const scope = existing ? existing.scope : String(body.scope || "");
  if (!["product", "category", "referral"].includes(scope))
    fail(messages.offer.scopeInvalid, BAD_REQUEST);

  const pick = (key) => (body[key] === undefined && existing ? existing[key] : body[key]);

  const title = String(pick("title") ?? "").trim();
  if (title.length < 2) fail(messages.offer.titleRequired, BAD_REQUEST);

  const type = scope === "referral" ? "flat" : pick("type") || "percent";
  if (!["percent", "flat"].includes(type)) fail(messages.offer.typeInvalid, BAD_REQUEST);

  const value = Number(pick("value"));
  if (!Number.isFinite(value) || value <= 0) fail(messages.offer.valueInvalid, BAD_REQUEST);
  if (type === "flat" && (!Number.isInteger(value) || value < 1))
    fail(messages.offer.flatWhole, BAD_REQUEST);
  if (type === "percent" && value > 100) fail(messages.offer.percentMax, BAD_REQUEST);
  if (scope === "referral") {
    if (!Number.isInteger(value) || value < 1)
      fail(messages.offer.referralWhole, BAD_REQUEST);
    if (value > MAX_REFERRAL_REWARD) fail(messages.offer.rewardMax, BAD_REQUEST);
  }

  const startsAt = readDate(pick("startsAt"));
  const endsAt = readDate(pick("endsAt"), true);
  if (startsAt && endsAt && endsAt <= startsAt) fail(messages.offer.datesOrder, BAD_REQUEST);

  const data = {
    scope,
    title,
    description: String(pick("description") ?? "").trim().slice(0, 240),
    type,
    value,
    startsAt,
    endsAt,
    isActive:
      body.isActive === undefined ? (existing ? existing.isActive : true) : Boolean(body.isActive),
    product: null,
    category: null,
  };

  if (scope === "product") {
    const productId = pick("product");
    if (!OBJECT_ID.test(String(productId || "")))
      fail(messages.offer.productRequired, BAD_REQUEST);
    const product = await Product.findOne({ _id: productId, status: { $ne: "deleted" } })
      .select("_id")
      .lean();
    if (!product) fail(messages.offer.productNotFound, NOT_FOUND);
    data.product = product._id;
  } else if (scope === "category") {
    const categoryId = pick("category");
    if (!OBJECT_ID.test(String(categoryId || "")))
      fail(messages.offer.categoryRequired, BAD_REQUEST);
    const category = await Category.findOne({ _id: categoryId, status: { $ne: "deleted" } })
      .select("_id")
      .lean();
    if (!category) fail(messages.offer.categoryNotFound, NOT_FOUND);
    data.category = category._id;
  } else {
    const rawCode =
      body.code === undefined ? existing?.code ?? "" : body.code;
    if (rawCode !== null && rawCode !== undefined && typeof rawCode !== "string")
      fail(messages.offer.codeInvalid, BAD_REQUEST);
    const raw = String(rawCode ?? "").trim().toUpperCase() || existing?.code || "";
    if (raw && !REFERRAL_CODE.test(raw)) fail(messages.offer.codeInvalid, BAD_REQUEST);
    data.code = raw || undefined;

    const rawMax = body.maxUses === undefined ? existing?.maxUses ?? null : body.maxUses;
    let maxUses = null;
    if (rawMax !== null && rawMax !== undefined && rawMax !== "") {
      const parsed = Number(rawMax);
      if (!Number.isInteger(parsed) || parsed < 1)
        fail(messages.offer.maxUsesInvalid, BAD_REQUEST);
      maxUses = parsed;
    }
    data.maxUses = maxUses;
  }

  return data;
};

const create = async (body, adminId) => {
  const data = await normalize(body);
  if (data.scope === "referral") {
    const creds = await newReferralCredentials();
    if (data.code && (await Offer.exists({ code: data.code })))
      fail(messages.offer.codeExists, CONFLICT);
    data.code = data.code || creds.code;
    data.token = creds.token;
  }
  let offer;
  try {
    offer = await Offer.create({ ...data, createdBy: adminId || null });
  } catch (err) {
    if (err.code === 11000) fail(messages.offer.codeExists, CONFLICT);
    throw err;
  }
  return adminView(await populated(offer._id));
};

const update = async (id, body) => {
  const existing = await Offer.findById(id);
  if (!existing) fail(messages.offer.notFound, NOT_FOUND);
  const data = await normalize(body, existing);
  if (data.scope === "referral") {
    if (data.code && data.code !== existing.code) {
      if (await Offer.exists({ _id: { $ne: existing._id }, code: data.code }))
        fail(messages.offer.codeExists, CONFLICT);
    } else {
      data.code = existing.code;
    }
    data.token = existing.token;
  } else {
    delete data.code;
  }
  Object.assign(existing, data);
  try {
    await existing.save();
  } catch (err) {
    if (err.code === 11000) fail(messages.offer.codeExists, CONFLICT);
    throw err;
  }
  return adminView(await populated(existing._id));
};

const list = async ({ scope } = {}) => {
  const filter = {};
  if (["product", "category", "referral"].includes(scope)) filter.scope = scope;
  const rows = await Offer.find(filter)
    .populate("product", "name")
    .populate("category", "name slug")
    .sort({ createdAt: -1 });
  const now = new Date();
  return rows.map((row) => adminView(row, now));
};

const toggle = async (id) => {
  const offer = await Offer.findById(id);
  if (!offer) fail(messages.offer.notFound, NOT_FOUND);
  offer.isActive = !offer.isActive;
  await offer.save();
  return adminView(await populated(offer._id));
};

// Used offers stay in place because signup records reference them; disabling
// stops them from affecting prices or referrals. The usage check is part of
// the delete filter so a concurrent claim cannot slip in between.
const remove = async (id) => {
  const deleted = await Offer.findOneAndDelete({
    _id: id,
    $or: [{ usedCount: 0 }, { usedCount: { $exists: false } }],
  });
  if (deleted) return { id: String(deleted._id) };
  if (await Offer.exists({ _id: id })) fail(messages.offer.usedCannotDelete, CONFLICT);
  fail(messages.offer.notFound, NOT_FOUND);
};

const findReferral = async (value, session = null) => {
  if (typeof value !== "string") return null;
  const key = value.trim();
  if (!REFERRAL_INPUT.test(key)) return null;
  const query = Offer.findOne({
    scope: "referral",
    $or: [{ code: key.toUpperCase() }, { token: key }],
  });
  if (session) query.session(session);
  return query;
};

// Public lookup used by the referral link page: only live offers resolve.
const resolveReferral = async (value) => {
  const offer = await findReferral(value);
  if (!offer || statusOf(offer) !== "live") fail(messages.offer.notLive, NOT_FOUND);
  return {
    code: offer.code,
    title: offer.title,
    description: offer.description || "",
    value: offer.value,
    endsAt: offer.endsAt || null,
  };
};

// Atomically checks the live window and usage cap on the stored document and
// bumps the counter inside the checkout transaction, so a concurrent cap
// change cannot be raced. Returns the claimed offer or null.
const redeemReferral = async (value, { session, now = new Date(), offerId = null } = {}) => {
  let match;
  if (offerId) {
    match = { _id: offerId };
  } else {
    if (typeof value !== "string") return null;
    const key = value.trim();
    if (!REFERRAL_INPUT.test(key)) return null;
    match = { $or: [{ code: key.toUpperCase() }, { token: key }] };
  }
  const claimed = await Offer.findOneAndUpdate(
    {
      scope: "referral",
      isActive: true,
      $and: [
        match,
        ...liveWindow(now),
        {
          $or: [
            { maxUses: null },
            { maxUses: { $exists: false } },
            { $expr: { $lt: [{ $ifNull: ["$usedCount", 0] }, "$maxUses"] } },
          ],
        },
      ],
    },
    { $inc: { usedCount: 1 } },
    { returnDocument: "after", session },
  );
  return claimed || null;
};

// Rewards a referred user on their first paid order. Runs in the checkout
// transaction: the offer is only counted and the wallet credited once, and any
// legacy signup credit stops the reward without touching the existing ledger.
const rewardReferral = async (userId, { session } = {}) => {
  const userQuery = User.findById(userId).select("referralOffer referralCode");
  if (session) userQuery.session(session);
  const user = await userQuery;
  if (!user || !user.referralOffer || !user.referralCode) return null;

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

  const offer = await redeemReferral(user.referralCode, {
    session,
    offerId: user.referralOffer,
  });
  await User.updateOne({ _id: userId }, { $set: { referralOffer: null } }, { session });
  if (!offer) return null;

  const walletBalance = await walletService.credit({
    userId,
    amount: offer.value,
    reason: "referral_reward",
    note: offer.title,
    key: `referral:${userId}`,
    session,
  });
  return { code: offer.code, amount: offer.value, walletBalance };
};

module.exports = {
  context,
  adminView,
  statusOf,
  create,
  update,
  list,
  toggle,
  remove,
  findReferral,
  resolveReferral,
  redeemReferral,
  rewardReferral,
  liveWindow,
};
