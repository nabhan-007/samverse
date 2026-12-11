const mongoose = require("mongoose");
const Product = require("../models/productModel");
const HomeConfig = require("../models/homeConfigModel");

const SECTIONS = ["hero", "deal", "featured", "bestseller"];
const MAX = { hero: 1, deal: 1, featured: 12, bestseller: 12 };
const DEFAULTS = { featured: 4, bestseller: 4 };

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

const save = async ({ sections = {}, limits: nextLimits = {} }) => {
  const ids = [];
  const ops = [];

  SECTIONS.forEach((name) => {
    const list = (sections[name] || [])
      .map(String)
      .filter((id) => mongoose.isValidObjectId(id))
      .slice(0, MAX[name]);
    list.forEach((id, index) => {
      ids.push(id);
      ops.push({
        updateOne: {
          filter: { _id: id, status: "active", mergedInto: null },
          update: { $set: { homePlacement: name, homeRank: list.length - index } },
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

  await Product.bulkWrite(ops);
  await HomeConfig.updateOne(
    { key: "home" },
    {
      $set: {
        featured: clamp(nextLimits.featured, DEFAULTS.featured),
        bestseller: clamp(nextLimits.bestseller, DEFAULTS.bestseller),
      },
    },
    { upsert: true },
  );

  return read();
};

module.exports = { read, save, limits };
