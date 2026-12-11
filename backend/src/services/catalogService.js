const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const variantService = require("./variantService");
const homeService = require("./homeService");
const pricing = require("../utils/pricing");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fail = (message, status) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const productView = (product) => {
  const saleLive = pricing.isLive(product.discount);
  const price = pricing.effectivePrice(product.price, product.discount);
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
    saleEndsAt: saleLive ? product.discount.endsAt || null : null,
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
    .sort({ name: 1 });
  return categories;
};

const activeCategoryIds = async () =>
  (await Category.find({ status: "active" }).select("_id")).map((row) => row._id);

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

const tally = (docs, pick) => {
  const counts = new Map();
  for (const doc of docs) {
    const raw = pick(doc);
    const values = Array.isArray(raw) ? raw : [raw];
    for (const value of values) {
      if (value === null || value === undefined || value === "") continue;
      counts.set(value, (counts.get(value) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => (typeof a.value === "number" ? a.value - b.value : String(a.value).localeCompare(String(b.value))));
};

const buildFacets = async (base, q) => {
  const keys = ["displayType", "refreshRate", "ram", "storage", "connectivity", "special"];
  const entries = await Promise.all(keys.map(async (key) => {
    const docs = await Product.find({ ...base, ...facetFilter(q, key) }).select("specs");
    if (key === "connectivity") return [key, Object.keys(connectivityMatch).map((value) => ({
      value,
      count: docs.filter((d) => {
        const field = connectivityMatch[value];
        const name = Object.keys(field)[0];
        return d.specs?.[name.split(".")[1]] === true;
      }).length,
    })).filter((x) => x.count > 0)];
    if (key === "special") {
      const all = tally(docs, (d) => d.specs?.specialFeatures || []);
      return [key, all.slice(0, 12)];
    }
    const field = { displayType: "displayType", refreshRate: "refreshRate", ram: "ramGB", storage: "storageGB" }[key];
    return [key, tally(docs, (d) => d.specs?.[field] || [])];
  }));
  return Object.fromEntries(entries);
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

  const base = {
    status: "active",
    mergedInto: null,
    category: { $in: await activeCategoryIds() },
  };
  const term = String(search ?? "").trim();
  if (term) base.name = new RegExp(escapeRx(term), "i");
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
  if (Number.isFinite(min) && min > 0) base.price = { $gte: min };
  if (Number.isFinite(max) && max > 0)
    base.price = { ...(base.price || {}), $lte: max };

  const filter = { ...base, ...facetFilter(query) };
  const sortMap = {
    latest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    name_asc: { name: 1 },
    name_desc: { name: -1 },
  };
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 12, 1), 50);

  let products;
  let total;
  if (sort === "featured") {
    const [facet] = await Product.aggregate([
      { $match: filter },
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
      {
        $facet: {
          data: [
            { $skip: (pageNum - 1) * limitNum },
            { $limit: limitNum },
            { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" } },
            { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
          ],
          total: [{ $count: "count" }],
        },
      },
    ]);
    products = facet.data;
    total = facet.total[0]?.count || 0;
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
  const facets = await buildFacets(base, query);
  await variantService.attach(products);

  return {
    products: products.map(productView),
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
  if (!product || product.status === "deleted") fail("Product not found", 404);
  if (product.mergedInto) {
    const parent = await Product.findById(product.mergedInto).populate("category", "name slug status");
    if (parent && parent.status === "active") product = parent;
  }
  if (product.status === "unlisted" || (product.category && product.category.status !== "active")) {
    const error = new Error(`${product.name} is not available`);
    error.status = 409;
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

  await variantService.attach([product, ...related]);

  return { product: productView(product), related: related.map(productView) };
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
  }).populate("category", "name slug");
  dealDocs.sort((a, b) => {
    if (a.homeRank !== b.homeRank) return b.homeRank - a.homeRank;
    if (!a.dealEndsAt && !b.dealEndsAt) return b.createdAt - a.createdAt;
    if (!a.dealEndsAt) return 1;
    if (!b.dealEndsAt) return -1;
    return new Date(a.dealEndsAt) - new Date(b.dealEndsAt) || b.createdAt - a.createdAt;
  });

  const [hero, featured, bestsellers, categories] = await Promise.all([
    pick("hero", 1), pick("featured", sizes.featured), pick("bestseller", sizes.bestseller), listCategories(),
  ]);
  const deal = dealDocs[0] || null;
  await variantService.attach([...hero, ...featured, ...bestsellers, ...[deal].filter(Boolean)]);
  return {
    hero: hero[0] ? productView(hero[0]) : null,
    featured: featured.map(productView),
    bestsellers: bestsellers.map(productView),
    deal: deal ? productView(deal) : null,
    categories,
  };
};

module.exports = { listProducts, listCategories, getProduct, listHome };
