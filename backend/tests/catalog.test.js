const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const Category = require("../src/models/categoryModel");
const Coupon = require("../src/models/couponModel");
const Product = require("../src/models/productModel");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();

let server;
let baseUrl;
let sequence = 0;
const categoryIds = [];
const productIds = [];
const couponIds = [];

const request = async (pathname) => {
  const response = await fetch(`${baseUrl}${pathname}`);
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
};

const facetMap = (rows) => Object.fromEntries(rows.map((row) => [row.value, row.count]));

const makeCategory = async () => {
  sequence += 1;
  const category = await Category.create({
    name: `Catalog Category ${sequence}`,
    slug: `catalog-cat-${suffix}-${sequence}`,
    status: "active",
  });
  categoryIds.push(category._id);
  return category;
};

const makeProduct = async (category, specs) => {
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
  });
  productIds.push(product._id);
  return product;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([Category.init(), Product.init(), Coupon.init()]);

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
