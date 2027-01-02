const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const Category = require("../src/models/categoryModel");
const Coupon = require("../src/models/couponModel");
const Offer = require("../src/models/offerModel");
const Product = require("../src/models/productModel");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();

let server;
let baseUrl;
let sequence = 0;
const categoryIds = [];
const productIds = [];
const couponIds = [];
const offerIds = [];

const request = async (pathname) => {
  const response = await fetch(`${baseUrl}${pathname}`);
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
};

const facetMap = (rows) => Object.fromEntries(rows.map((row) => [row.value, row.count]));

const makeCategory = async (overrides = {}) => {
  sequence += 1;
  const category = await Category.create({
    name: `Catalog Category ${sequence}`,
    slug: `catalog-cat-${suffix}-${sequence}`,
    status: "active",
    ...overrides,
  });
  categoryIds.push(category._id);
  return category;
};

const makeProduct = async (category, specs, extra = {}) => {
  sequence += 1;
  const product = await Product.create({
    name: `Catalog Product ${suffix}-${sequence}`,
    slug: `catalog-${suffix}-${sequence}`,
    description: "Disposable product created by the catalog tests.",
    brand: "Samverse Test",
    category: category._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/catalog/${suffix}-${sequence}-${index}.jpg`,
      publicId: `catalog-${suffix}-${sequence}-${index}`,
    })),
    mrp: 2000,
    price: 1500,
    stock: 5,
    status: "active",
    specs,
    ...extra,
  });
  productIds.push(product._id);
  return product;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([Category.init(), Product.init(), Coupon.init(), Offer.init()]);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await Product.deleteMany({ _id: { $in: productIds } });
  await Coupon.deleteMany({ _id: { $in: couponIds } });
  await Offer.deleteMany({ _id: { $in: offerIds } });
  await Category.deleteMany({ _id: { $in: categoryIds } });
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

// Finding 6: facet counts come from one aggregation per facet and must match
// the products in the searched category.
test("catalog facets count the products in the filtered category", async () => {
  const category = await makeCategory();
  await makeProduct(category, {
    displayType: "AMOLED",
    refreshRate: 120,
    ramGB: [8],
    storageGB: [128],
    specialFeatures: ["IP68"],
    network5g: true,
  });
  await makeProduct(category, {
    displayType: "AMOLED",
    refreshRate: 90,
    ramGB: [12],
    storageGB: [256, 512],
    specialFeatures: ["Wireless charging"],
    nfc: true,
  });
  await makeProduct(category, {
    displayType: "IPS LCD",
    refreshRate: 60,
    ramGB: [8, 12],
    storageGB: [128],
    specialFeatures: ["IP68"],
    network4g: true,
  });

  const { status, json } = await request(`/products?category=${category.slug}&limit=50&sort=latest`);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.pagination.total, 3);
  assert.equal(json.products.length, 3);
  assert.ok(
    json.categories.some((row) => row.slug === category.slug),
    "catalog response carries the active category list",
  );

  const { facets } = json;
  assert.deepEqual(facetMap(facets.displayType), { AMOLED: 2, "IPS LCD": 1 });
  assert.deepEqual(facetMap(facets.refreshRate), { 60: 1, 90: 1, 120: 1 });
  assert.deepEqual(facetMap(facets.ram), { 8: 2, 12: 2 });
  assert.deepEqual(facetMap(facets.storage), { 128: 2, 256: 1, 512: 1 });
  assert.deepEqual(facetMap(facets.connectivity), { "5G": 1, "4G": 1, NFC: 1 });
  assert.deepEqual(facetMap(facets.special), { IP68: 2, "Wireless charging": 1 });
});

test("a facet keeps its own values while another facet narrows it", async () => {
  const category = await makeCategory();
  const amoled = await makeProduct(category, { displayType: "AMOLED", ramGB: [8] });
  await makeProduct(category, { displayType: "IPS LCD", ramGB: [12] });

  const { status, json } = await request(`/products?category=${category.slug}&ram=8`);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.pagination.total, 1);
  assert.equal(String(json.products[0]._id), String(amoled._id));

  // Applying the ram filter must not hide the other ram choice.
  assert.deepEqual(facetMap(json.facets.ram), { 8: 1, 12: 1 });
  // It must narrow the unrelated facets.
  assert.deepEqual(facetMap(json.facets.displayType), { AMOLED: 1 });
});

test("each facet keeps its own choices while every other active facet narrows it", async () => {
  const category = await makeCategory();
  await makeProduct(category, {
    displayType: "AMOLED",
    ramGB: [8],
    network5g: true,
  });
  await makeProduct(category, {
    displayType: "AMOLED",
    ramGB: [12],
    nfc: true,
  });
  await makeProduct(category, {
    displayType: "IPS LCD",
    ramGB: [8],
    network4g: true,
  });

  const { status, json } = await request(
    `/products?category=${category.slug}&displayType=AMOLED&connectivity=5G`,
  );
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.pagination.total, 1);

  // Connectivity is applied to display type, display type is applied to
  // connectivity, and both narrow RAM.
  assert.deepEqual(facetMap(json.facets.displayType), { AMOLED: 1 });
  assert.deepEqual(facetMap(json.facets.connectivity), { "5G": 1, NFC: 1 });
  assert.deepEqual(facetMap(json.facets.ram), { 8: 1 });
});

// Finding 12: the product page picks its offer blocks from these fields, so the
// live coupon list has to keep scope, productIds and categoryIds.
test("live coupons keep the scope and targets the product page filters on", async () => {
  const category = await makeCategory();
  const product = await makeProduct(category, {});
  const n = ++sequence;
  const code = (prefix) => `${prefix}${n}${suffix.slice(-6)}`.toUpperCase().slice(0, 20);

  const all = await Coupon.create({ code: code("all"), type: "flat", value: 100 });
  const forProduct = await Coupon.create({
    code: code("prod"),
    type: "flat",
    value: 100,
    scope: "product",
    productIds: [product._id],
  });
  const forCategory = await Coupon.create({
    code: code("cat"),
    type: "flat",
    value: 100,
    scope: "category",
    categoryIds: [category._id],
  });
  const expired = await Coupon.create({
    code: code("exp"),
    type: "flat",
    value: 100,
    expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
  });
  const inactive = await Coupon.create({
    code: code("off"),
    type: "flat",
    value: 100,
    isActive: false,
  });
  couponIds.push(all._id, forProduct._id, forCategory._id, expired._id, inactive._id);

  const { status, json } = await request("/products/coupons");
  assert.equal(status, 200, JSON.stringify(json));
  const byCode = new Map(json.data.coupons.map((entry) => [entry.code, entry]));

  assert.equal(byCode.get(all.code)?.scope, "all");
  assert.deepEqual(byCode.get(all.code)?.productIds, []);

  const productEntry = byCode.get(forProduct.code);
  assert.equal(productEntry?.scope, "product");
  assert.deepEqual(productEntry?.productIds.map(String), [String(product._id)]);

  const categoryEntry = byCode.get(forCategory.code);
  assert.equal(categoryEntry?.scope, "category");
  assert.deepEqual(categoryEntry?.categoryIds.map(String), [String(category._id)]);

  assert.equal(byCode.has(expired.code), false, "an expired coupon is not an offer");
  assert.equal(byCode.has(inactive.code), false, "an inactive coupon is not an offer");
});

test("search matches active category names and slugs, not only product names", async () => {
  const marker = `phones-${suffix}`;
  const category = await makeCategory({ name: `Phones ${suffix}`, slug: marker });
  const first = await makeProduct(category, {});
  const second = await makeProduct(category, {});

  const byName = await request(
    `/products?search=${encodeURIComponent(`Phones ${suffix}`)}&limit=50&sort=latest`,
  );
  assert.equal(byName.status, 200, JSON.stringify(byName.json));
  assert.equal(byName.json.pagination.total, 2);
  assert.deepEqual(
    byName.json.products.map((row) => String(row._id)).sort(),
    [String(first._id), String(second._id)].sort(),
  );

  const bySlug = await request(
    `/products?search=${encodeURIComponent(`  ${marker.toUpperCase()}  `)}&limit=50&sort=latest`,
  );
  assert.equal(bySlug.status, 200, JSON.stringify(bySlug.json));
  assert.equal(bySlug.json.pagination.total, 2);

  const nonsense = await request(`/products?search=nomatch${suffix}&limit=50&sort=latest`);
  assert.equal(nonsense.status, 200, JSON.stringify(nonsense.json));
  assert.equal(nonsense.json.pagination.total, 0);
});

test("price filters and sorts use the live effective price", async () => {
  const category = await makeCategory();
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const live = await makeProduct(
    category,
    {},
    { price: 1000, discount: { type: "percent", value: 20, startsAt: past, endsAt: future } },
  );
  const expired = await makeProduct(
    category,
    {},
    { price: 1000, discount: { type: "percent", value: 50, startsAt: past, endsAt: past } },
  );
  const flat = await makeProduct(
    category,
    {},
    { price: 1200, discount: { type: "flat", value: 100, endsAt: future } },
  );
  const ids = (json) => json.products.map((row) => String(row._id));
  const query = (params) =>
    request(`/products?category=${category.slug}&limit=50&${params}`);

  const max = await query("maxPrice=850&sort=latest");
  assert.equal(max.status, 200, JSON.stringify(max.json));
  assert.equal(max.json.pagination.total, 1);
  assert.deepEqual(ids(max.json), [String(live._id)]);
  assert.equal(max.json.products[0].price, 800);

  const min = await query("minPrice=900&sort=latest");
  assert.equal(min.status, 200, JSON.stringify(min.json));
  assert.equal(min.json.pagination.total, 2);
  assert.deepEqual(ids(min.json).sort(), [String(expired._id), String(flat._id)].sort());

  const expiredBand = await query("minPrice=950&maxPrice=1050&sort=latest");
  assert.equal(expiredBand.status, 200, JSON.stringify(expiredBand.json));
  assert.equal(expiredBand.json.pagination.total, 1);
  assert.deepEqual(ids(expiredBand.json), [String(expired._id)]);
  assert.equal(expiredBand.json.products[0].price, 1000);

  const asc = await query("sort=price_asc");
  assert.equal(asc.status, 200, JSON.stringify(asc.json));
  assert.deepEqual(ids(asc.json), [String(live._id), String(expired._id), String(flat._id)]);

  const desc = await query("sort=price_desc");
  assert.equal(desc.status, 200, JSON.stringify(desc.json));
  assert.deepEqual(ids(desc.json), [String(flat._id), String(expired._id), String(live._id)]);
});

test("price filters and sorts compare sale, product offer and category offer prices", async () => {
  const category = await makeCategory();
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const saleWins = await makeProduct(
    category,
    {},
    { price: 1000, discount: { type: "percent", value: 20, startsAt: past, endsAt: future } },
  );
  const productOfferWins = await makeProduct(
    category,
    {},
    { price: 1000, discount: { type: "percent", value: 5, startsAt: past, endsAt: future } },
  );
  const categoryOfferWins = await makeProduct(category, {}, { price: 1000 });

  const categoryOffer = await Offer.create({
    title: `Category offer ${suffix}`,
    scope: "category",
    category: category._id,
    type: "percent",
    value: 10,
    startsAt: past,
    endsAt: future,
  });
  const productOffer = await Offer.create({
    title: `Product offer ${suffix}`,
    scope: "product",
    product: productOfferWins._id,
    type: "flat",
    value: 250,
    startsAt: past,
    endsAt: future,
  });
  offerIds.push(categoryOffer._id, productOffer._id);

  const ids = (json) => json.products.map((row) => String(row._id));
  const query = (params) => request(`/products?category=${category.slug}&limit=50&${params}`);

  const asc = await query("sort=price_asc");
  assert.equal(asc.status, 200, JSON.stringify(asc.json));
  assert.deepEqual(ids(asc.json), [
    String(productOfferWins._id),
    String(saleWins._id),
    String(categoryOfferWins._id),
  ]);
  assert.deepEqual(
    asc.json.products.map((row) => row.price),
    [750, 800, 900],
  );

  const desc = await query("sort=price_desc");
  assert.equal(desc.status, 200, JSON.stringify(desc.json));
  assert.deepEqual(ids(desc.json), [
    String(categoryOfferWins._id),
    String(saleWins._id),
    String(productOfferWins._id),
  ]);

  const band = await query("minPrice=760&maxPrice=850&sort=latest");
  assert.equal(band.status, 200, JSON.stringify(band.json));
  assert.equal(band.json.pagination.total, 1);
  assert.deepEqual(ids(band.json), [String(saleWins._id)]);
  assert.equal(band.json.products[0].price, 800);

  const offersOnly = await query("minPrice=700&maxPrice=760&sort=latest");
  assert.equal(offersOnly.status, 200, JSON.stringify(offersOnly.json));
  assert.deepEqual(ids(offersOnly.json), [String(productOfferWins._id)]);
});

test("expired and not-yet-started offers do not change the effective price", async () => {
  const category = await makeCategory();
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const plain = await makeProduct(category, {}, { price: 1000 });
  const product = await makeProduct(category, {}, { price: 1000 });

  const offers = await Offer.create([
    {
      title: `Expired category offer ${suffix}`,
      scope: "category",
      category: category._id,
      type: "percent",
      value: 10,
      startsAt: past,
      endsAt: past,
    },
    {
      title: `Future category offer ${suffix}`,
      scope: "category",
      category: category._id,
      type: "flat",
      value: 300,
      startsAt: future,
      endsAt: future,
    },
    {
      title: `Expired product offer ${suffix}`,
      scope: "product",
      product: product._id,
      type: "flat",
      value: 250,
      startsAt: past,
      endsAt: past,
    },
  ]);
  offerIds.push(...offers.map((offer) => offer._id));

  const list = await request(`/products?category=${category.slug}&limit=50&sort=price_asc`);
  assert.equal(list.status, 200, JSON.stringify(list.json));
  assert.deepEqual(
    list.json.products.map((row) => [String(row._id), row.price]).sort(),
    [
      [String(plain._id), 1000],
      [String(product._id), 1000],
    ].sort(),
  );

  for (const row of [plain, product]) {
    const single = await request(`/products/${row._id}`);
    assert.equal(single.status, 200, JSON.stringify(single.json));
    assert.equal(single.json.product.price, 1000);
  }
});

test("seed manifest gives every product a unique description within its category", () => {
  const manifestPath = path.join(__dirname, "..", "seed-assets", "products", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.length, 51);
  const byCategory = new Map();
  for (const product of manifest) {
    assert.ok(product.description?.trim(), `${product.slug} has no description`);
    assert.ok(
      product.images.length >= 3 && product.images.length <= 10,
      `${product.slug} product gallery must stay within the 3-10 image limit`,
    );
    for (const colour of product.colours || []) {
      assert.ok(colour.images?.length > 0, `${product.slug} ${colour.name} has no images`);
      for (const image of colour.images) {
        assert.match(image.url, /^\/uploads\/products\/seed\/.+\.jpg$/);
        assert.equal(image.publicId, `seed-${image.url.split("/").pop()}`);
      }
    }
    if (!byCategory.has(product.category)) byCategory.set(product.category, new Map());
    const seen = byCategory.get(product.category);
    assert.equal(
      seen.get(product.description),
      undefined,
      `${product.slug} repeats the description of ${seen.get(product.description)}`,
    );
    seen.set(product.description, product.slug);
  }
});
