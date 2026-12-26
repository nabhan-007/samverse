const mongoose = require("mongoose");
const Product = require("../models/productModel");
const HomeConfig = require("../models/homeConfigModel");
const { BAD_REQUEST } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const SECTIONS = ["hero", "deal", "featured", "bestseller"];
const MAX = { hero: 1, deal: 1, featured: 12, bestseller: 12 };
const DEFAULTS = { featured: 4, bestseller: 4 };

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const clamp = (value, fallback) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(12, Math.max(1, n)) : fallback;
};

const limits = async () => {
  const doc = await HomeConfig.findOne({ key: "home" }).lean();
  return {
    featured: clamp(doc?.featured, DEFAULTS.featured),
    bestseller: clamp(doc?.bestseller, DEFAULTS.bestseller),
  };
};

const read = async () => {
  const [picked, all] = await Promise.all([
    Product.find({ status: "active", mergedInto: null, homePlacement: { $ne: "none" } })
      .select("name images homePlacement homeRank category")
      .populate("category", "name")
      .sort({ homeRank: -1, createdAt: -1 })
      .lean(),
    Product.find({ status: "active", mergedInto: null })
      .select("name images homePlacement")
      .sort({ name: 1 })
      .lean(),
  ]);

  const sections = { hero: [], deal: [], featured: [], bestseller: [] };
  picked.forEach((product) => sections[product.homePlacement]?.push(product));

  return { sections, limits: await limits(), products: all };
};

const save = async (body = {}) => {
  const { sections, limits: nextLimits } = isObject(body) ? body : {};
  if (!isObject(sections) || !SECTIONS.every((name) => Array.isArray(sections[name]))) {
    fail(messages.home.invalidSections, BAD_REQUEST);
  }
  if (nextLimits !== undefined && !isObject(nextLimits)) {
    fail(messages.home.invalidLimits, BAD_REQUEST);
  }

  const ids = [];
  const seen = new Set();
  const picked = {};
  SECTIONS.forEach((name) => {
    const raw = sections[name];
    if (raw.length > MAX[name]) fail(messages.home.invalidSections, BAD_REQUEST);
    picked[name] = raw.map((value) => {
      const id = String(value ?? "").toLowerCase();
      if (!/^[0-9a-f]{24}$/.test(id) || seen.has(id)) {
        fail(messages.home.invalidSections, BAD_REQUEST);
      }
      seen.add(id);
      ids.push(id);
      return id;
    });
  });

  const limitKeys = ["featured", "bestseller"];
  const requestedLimits = {};
  limitKeys.forEach((key) => {
    if (!nextLimits || !Object.prototype.hasOwnProperty.call(nextLimits, key)) return;
    const value = nextLimits[key];
    if (
      value === undefined ||
      value === null ||
      typeof value === "boolean" ||
      (typeof value === "string" && !value.trim())
    ) {
      if (value === undefined) return;
      fail(messages.home.invalidLimits, BAD_REQUEST);
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) fail(messages.home.invalidLimits, BAD_REQUEST);
    requestedLimits[key] = clamp(parsed, DEFAULTS[key]);
  });

  const ops = [];
  SECTIONS.forEach((name) => {
    const list = picked[name];
    list.forEach((id, index) => {
      const update = { homePlacement: name, homeRank: list.length - index };
      if (name !== "deal") update.dealEndsAt = null;
      ops.push({
        updateOne: {
          filter: { _id: id, status: "active", mergedInto: null },
          update: { $set: update },
        },
      });
    });
  });

  // Anything that dropped out of the payload leaves the home page in the same
  // command, so a failed save cannot leave one product in two sections.
  ops.push({
    updateMany: {
      filter: { homePlacement: { $ne: "none" }, _id: { $nin: ids } },
      update: { $set: { homePlacement: "none", homeRank: 0, dealEndsAt: null } },
    },
  });

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const active = await Product.find({
        _id: { $in: ids },
        status: "active",
        mergedInto: null,
      })
        .select("_id")
        .session(session)
        .lean();
      if (active.length !== ids.length) fail(messages.home.invalidSections, BAD_REQUEST);

      const current = await HomeConfig.findOne({ key: "home" }).session(session).lean();
      const next = {};
      limitKeys.forEach((key) => {
        next[key] =
          requestedLimits[key] ?? clamp(current?.[key], DEFAULTS[key]);
      });

      await Product.bulkWrite(ops, { session });
      await HomeConfig.updateOne(
        { key: "home" },
        { $set: next },
        { upsert: true, session },
      );
    });
  } finally {
    await session.endSession();
  }

  return read();
};

module.exports = { read, save, limits };
