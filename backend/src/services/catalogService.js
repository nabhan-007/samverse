const mongoose = require("mongoose");
const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const variantService = require("./variantService");
const offerService = require("./offerService");
const homeService = require("./homeService");
const pricing = require("../utils/pricing");
const { CONFLICT, NOT_FOUND } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Mirrors utils/pricing.effectivePrice in aggregation expressions so list
// filters and sorts see the same live price as productView.
const discountPriceExpr = (baseExpr, discountExpr, now) => ({
  $let: {
    vars: { base: baseExpr, discount: discountExpr },
    in: {
      $let: {
        vars: {
          live: {
            $and: [
              { $in: [{ $ifNull: ["$$discount.type", ""] }, ["percent", "flat"]] },
              { $gt: [{ $ifNull: ["$$discount.value", 0] }, 0] },
              {
                $or: [
                  { $eq: [{ $ifNull: ["$$discount.startsAt", null] }, null] },
                  { $lte: ["$$discount.startsAt", now] },
                ],
              },
              {
                $or: [
                  { $eq: [{ $ifNull: ["$$discount.endsAt", null] }, null] },
                  { $gt: ["$$discount.endsAt", now] },
                ],
              },
            ],
          },
          raw: {
            $cond: [
              { $eq: ["$$discount.type", "percent"] },
              { $divide: [{ $multiply: ["$$base", "$$discount.value"] }, 100] },
              { $ifNull: ["$$discount.value", 0] },
            ],
          },
        },
        in: {
          $cond: [
            { $and: [{ $gt: ["$$base", 0] }, "$$live"] },
            {
              $max: [
                {
                  $subtract: [
                    "$$base",
                    {
                      $min: [
                        { $floor: { $add: ["$$raw", 0.5] } },
                        { $subtract: ["$$base", 1] },
                      ],
                    },
                  ],
                },
                1,
              ],
            },
            "$$base",
          ],
        },
      },
    },
  },
});

// Product sale, product offer and category offer all compete at read time;
// the lowest resulting price wins, matching pricing.bestOffer.
const effectivePriceExpr = (now, offers = null) => {
  const baseExpr = { $ifNull: ["$price", 0] };
  const saleExpr = discountPriceExpr(baseExpr, { $ifNull: ["$discount", {}] }, now);
  const entries = [];
  if (offers) {
    const add = (scope, map) => {
      for (const [id, list] of map) {
        for (const { type, value, startsAt, endsAt } of list) {
          entries.push({
            scope,
            ref: new mongoose.Types.ObjectId(id),
            type,
            value,
            startsAt: startsAt ?? null,
            endsAt: endsAt ?? null,
          });
        }
      }
    };
    add("product", offers.byProduct);
    add("category", offers.byCategory);
  }
  if (entries.length === 0) return saleExpr;
  const offerExpr = {
    $let: {
      vars: {
        matched: {
          $filter: {
            input: { $literal: entries },
            as: "o",
            cond: {
              $or: [
                { $and: [{ $eq: ["$$o.scope", "product"] }, { $eq: ["$$o.ref", "$_id"] }] },
                { $and: [{ $eq: ["$$o.scope", "category"] }, { $eq: ["$$o.ref", "$category"] }] },
              ],
            },
          },
        },
      },
      in: {
        $cond: [
          { $gt: [{ $size: "$$matched" }, 0] },
          {
            $min: {
              $map: {
                input: "$$matched",
                as: "o",
                in: discountPriceExpr(baseExpr, "$$o", now),
              },
            },
          },
          baseExpr,
        ],
      },
    },
  };
  return { $min: [saleExpr, offerExpr] };
};

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const productView = (product, offers = null, now = new Date()) => {
  const best = pricing.bestOffer(
    product.price,
    offers ? offers.discountsFor(product) : [product.discount],
    now,
  );
  const price = best.price;
  return {
    _id: product._id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    brand: product.brand,
    category: product.category?._id || product.category,
    categoryName: product.category?.name || "",
    categorySlug: product.category?.slug || "",
    images: product.images,
    mrp: product.mrp,
    price,
    discountPercent: pricing.percentOff(product.mrp, price),
    saleEndsAt: best.discount?.endsAt || null,
    stock: product.stock,
    highlights: product.highlights,
    homePlacement: product.homePlacement || "none",
    dealEndsAt: product.dealEndsAt || null,
    rating: product.rating,
    specs: product.specs || {},
    codEligible: product.codEligible !== false,
    variants: product.variants || [],
    variantCount: product.variants?.length || 0,
    priceFrom: (product.variants?.length || 0) > 1,
    defaultVariantId:
      product.variants?.find((variant) => variant.isDefault)?._id ||
      product.variants?.[0]?._id ||
      null,
    createdAt: product.createdAt,
  };
};

const listCategories = async () => {
  const categories = await Category.find({ status: "active", isSystem: { $ne: true } })
    .select("name slug")
    .sort({ name: 1 })
    .limit(200);
  return categories;
};

const activeCategoryIds = async () =>
  (await Category.find({ status: "active" }).select("_id").limit(500)).map((row) => row._id);

const listValues = (value) =>
  Array.isArray(value) ? value : String(value ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const connectivityMatch = {
  "5G": { "specs.network5g": true },
  "4G": { "specs.network4g": true },
  NFC: { "specs.nfc": true },
  "Dual SIM": { "specs.dualSim": true },
  Fingerprint: { "specs.fingerprint": true },
};

const facetFilter = (q, skip = "") => {
  const filter = {};
  const displayTypes = listValues(q.displayType);
  const refreshRates = listValues(q.refreshRate);
  const ram = listValues(q.ram);
  const storage = listValues(q.storage);
  const connectivity = listValues(q.connectivity);
  const special = listValues(q.special);
  const batteryMin = Number(q.batteryMin);

  if (skip !== "displayType" && displayTypes.length)
    filter["specs.displayType"] = { $in: displayTypes };
  if (skip !== "refreshRate" && refreshRates.length)
    filter["specs.refreshRate"] = { $in: refreshRates.map(Number) };
  if (skip !== "ram" && ram.length)
    filter["specs.ramGB"] = { $in: ram.map(Number) };
  if (skip !== "storage" && storage.length)
    filter["specs.storageGB"] = { $in: storage.map(Number) };
  if (skip !== "connectivity" && connectivity.length) {
    const clauses = connectivity.map((c) => connectivityMatch[c]).filter(Boolean);
    if (clauses.length) filter.$or = clauses;
  }
  if (skip !== "special" && special.length)
    filter["specs.specialFeatures"] = { $in: special };
  if (skip !== "battery" && Number.isFinite(batteryMin) && batteryMin > 0)
    filter["specs.batteryMah"] = { $gte: batteryMin };
  if (skip !== "cod" && String(q.cod) === "true") filter.codEligible = true;
  return filter;
};

// Facet counts are grouped inside MongoDB: the catalog may hold thousands of
// products, so only the counts travel back, never the documents.
const FACET_FIELD = {
  displayType: "displayType",
  refreshRate: "refreshRate",
  ram: "ramGB",
  storage: "storageGB",
};

const sortFacet = (rows) =>
  rows.sort((a, b) =>
    typeof a.value === "number"
      ? a.value - b.value
      : String(a.value).localeCompare(String(b.value)),
  );

const facetCounts = async (base, q, key, { array = false } = {}) => {
  const pipeline = [{ $match: { ...base, ...facetFilter(q, key) } }];
  if (array) pipeline.push({ $unwind: `$specs.${FACET_FIELD[key]}` });
  pipeline.push(
    { $group: { _id: `$specs.${FACET_FIELD[key]}`, count: { $sum: 1 } } },
    { $match: { _id: { $nin: [null, ""] } } },
  );
  const rows = await Product.aggregate(pipeline);
  return sortFacet(rows.map((row) => ({ value: row._id, count: row.count })));
};

const specialCounts = async (base, q) => {
  const rows = await Product.aggregate([
    { $match: { ...base, ...facetFilter(q, "special") } },
    { $unwind: "$specs.specialFeatures" },
    { $group: { _id: "$specs.specialFeatures", count: { $sum: 1 } } },
    { $match: { _id: { $nin: [null, ""] } } },
    { $sort: { _id: 1 } },
    { $limit: 12 },
  ]);
  return rows.map((row) => ({ value: row._id, count: row.count }));
};

const connectivityCounts = async (base, q) => {
  const flags = Object.entries(connectivityMatch).map(([value, field]) => ({
    value,
    path: `$${Object.keys(field)[0]}`,
  }));
  const group = { _id: null };
  flags.forEach((flag, index) => {
    group[`f${index}`] = { $sum: { $cond: [flag.path, 1, 0] } };
  });
  const [row] = await Product.aggregate([
    { $match: { ...base, ...facetFilter(q, "connectivity") } },
    { $group: group },
  ]);
  if (!row) return [];
  return flags
    .map((flag, index) => ({ value: flag.value, count: row[`f${index}`] }))
    .filter((entry) => entry.count > 0);
};

const buildFacets = async (base, q) => {
  const [displayType, refreshRate, ram, storage, connectivity, special] = await Promise.all([
    facetCounts(base, q, "displayType"),
    facetCounts(base, q, "refreshRate"),
    facetCounts(base, q, "ram", { array: true }),
    facetCounts(base, q, "storage", { array: true }),
    connectivityCounts(base, q),
    specialCounts(base, q),
  ]);
  return { displayType, refreshRate, ram, storage, connectivity, special };
};

const listProducts = async (query = {}) => {
  const {
    search = "",
    page = 1,
    limit = 12,
    sort = "featured",
    category = "",
    minPrice,
    maxPrice,
  } = query;

  const now = new Date();
  const offers = await offerService.context(now);
  const base = {
    status: "active",
    mergedInto: null,
    category: { $in: await activeCategoryIds() },
  };
  const term = String(search ?? "").trim();
  if (term) {
    const rx = new RegExp(escapeRx(term), "i");
    const matchedCategories = await Category.find({
      status: "active",
      $or: [{ name: rx }, { slug: term.toLowerCase() }],
    })
      .select("_id")
      .limit(50);
    base.$and = [
      {
        $or: [
          { name: rx },
          { category: { $in: matchedCategories.map((row) => row._id) } },
        ],
      },
    ];
  }
  if (category) {
    const categoryDoc = await Category.findOne({
      status: "active",
      ...(/^[0-9a-fA-F]{24}$/.test(String(category))
        ? { _id: category }
        : { slug: String(category).toLowerCase() }),
    }).select("_id");
    base.category = categoryDoc ? categoryDoc._id : { $in: [] };
  }

  const min = Number(minPrice);
  const max = Number(maxPrice);
  const bounds = {};
  if (Number.isFinite(min) && min > 0) bounds.$gte = min;
  if (Number.isFinite(max) && max > 0) bounds.$lte = max;
  const priceBounds = Object.keys(bounds).length > 0;
  const priceSort = sort === "price_asc" || sort === "price_desc";
  const needsPipeline = sort === "featured" || priceSort || priceBounds;

  const filter = { ...base, ...facetFilter(query) };
  const sortMap = {
    latest: { createdAt: -1 },
    name_asc: { name: 1 },
    name_desc: { name: -1 },
  };
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 12, 1), 50);

  let products;
  let total;
  if (needsPipeline) {
    const pipeline = [
      { $match: filter },
      { $addFields: { effPrice: effectivePriceExpr(now, offers) } },
    ];
    if (priceBounds) pipeline.push({ $match: { effPrice: bounds } });
    if (sort === "featured") {
      pipeline.push(
        {
          $addFields: {
            _featuredRank: {
              $switch: {
                branches: [
                  { case: { $eq: ["$homePlacement", "deal"] }, then: 0 },
                  { case: { $eq: ["$homePlacement", "featured"] }, then: 1 },
                  { case: { $eq: ["$homePlacement", "hero"] }, then: 2 },
                  { case: { $eq: ["$homePlacement", "bestseller"] }, then: 3 },
                ],
                default: 4,
              },
            },
          },
        },
        { $sort: { _featuredRank: 1, "rating.average": -1, createdAt: -1, _id: -1 } },
      );
    } else {
      const sortSpec = priceSort
        ? { effPrice: sort === "price_asc" ? 1 : -1 }
        : sortMap[sort] || sortMap.latest;
      pipeline.push({ $sort: sortSpec });
    }
    pipeline.push({
      $facet: {
        data: [
          { $skip: (pageNum - 1) * limitNum },
          { $limit: limitNum },
          { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" } },
          { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        ],
        total: [{ $count: "count" }],
      },
    });
    const [facet] = await Product.aggregate(pipeline);
    products = facet?.data || [];
    total = facet?.total?.[0]?.count || 0;
  } else {
    [products, total] = await Promise.all([
      Product.find(filter)
        .populate("category", "name slug")
        .sort(sortMap[sort] || sortMap.latest)
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Product.countDocuments(filter),
    ]);
  }
  const facetBase = priceBounds
    ? {
        ...base,
        $expr: {
          $and: [
            ...(bounds.$gte !== undefined
              ? [{ $gte: [effectivePriceExpr(now, offers), bounds.$gte] }]
              : []),
            ...(bounds.$lte !== undefined
              ? [{ $lte: [effectivePriceExpr(now, offers), bounds.$lte] }]
              : []),
          ],
        },
      }
    : base;
  const facets = await buildFacets(facetBase, query);
  await variantService.attach(products);

  return {
    products: products.map((product) => productView(product, offers, now)),
    categories: await listCategories(),
    facets,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};

const getProduct = async (id) => {
  let product = await Product.findById(id).populate("category", "name slug status");
  if (!product || product.status === "deleted") fail(messages.common.productNotFound, NOT_FOUND);
  if (product.mergedInto) {
    const parent = await Product.findById(product.mergedInto).populate("category", "name slug status");
    if (parent && parent.status === "active") product = parent;
  }
  if (product.status === "unlisted" || (product.category && product.category.status !== "active")) {
    const error = new Error(messages.product.unavailable(product.name));
    error.status = CONFLICT;
    error.code = "PRODUCT_UNAVAILABLE";
    throw error;
  }

  const related = await Product.find({
    status: "active",
    category: product.category?._id || product.category,
    _id: { $ne: product._id },
    mergedInto: null,
  })
    .populate("category", "name slug")
    .sort({ createdAt: -1 })
    .limit(4);

  const now = new Date();
  const offers = await offerService.context(now);
  await variantService.attach([product, ...related]);

  return {
    product: productView(product, offers, now),
    related: related.map((item) => productView(item, offers, now)),
  };
};

const listHome = async () => {
  const inCategory = { category: { $in: await activeCategoryIds() } };
  const sizes = await homeService.limits();
  const pick = async (placement, limit) =>
    Product.find({ status: "active", homePlacement: placement, mergedInto: null, ...inCategory })
      .populate("category", "name slug")
      .sort({ homeRank: -1, createdAt: -1 })
      .limit(limit);
  const now = new Date();
  const dealDocs = await Product.find({
    status: "active",
    homePlacement: "deal",
    mergedInto: null,
    ...inCategory,
    $or: [{ dealEndsAt: null }, { dealEndsAt: { $gt: now } }],
  })
    .populate("category", "name slug")
    .sort({ homeRank: -1, createdAt: -1 })
    .limit(200);
  dealDocs.sort((a, b) => {
    if (a.homeRank !== b.homeRank) return b.homeRank - a.homeRank;
    if (!a.dealEndsAt && !b.dealEndsAt) return b.createdAt - a.createdAt;
    if (!a.dealEndsAt) return 1;
    if (!b.dealEndsAt) return -1;
    return new Date(a.dealEndsAt) - new Date(b.dealEndsAt) || b.createdAt - a.createdAt;
  });

  const [offers, hero, featured, bestsellers, categories] = await Promise.all([
    offerService.context(now),
    pick("hero", 1),
    pick("featured", sizes.featured),
    pick("bestseller", sizes.bestseller),
    listCategories(),
  ]);
  const deal = dealDocs[0] || null;
  await variantService.attach([...hero, ...featured, ...bestsellers, ...[deal].filter(Boolean)]);
  return {
    hero: hero[0] ? productView(hero[0], offers, now) : null,
    featured: featured.map((item) => productView(item, offers, now)),
    bestsellers: bestsellers.map((item) => productView(item, offers, now)),
    deal: deal ? productView(deal, offers, now) : null,
    categories,
  };
};

module.exports = { listProducts, listCategories, getProduct, listHome };
