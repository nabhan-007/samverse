const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const Product = require("../src/models/productModel");
const Category = require("../src/models/categoryModel");
const User = require("../src/models/userModel");
const Variant = require("../src/models/variantModel");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();

let server;
let baseUrl;
let adminToken;
let shopperToken;
const userIds = [];
const productIds = [];
const variantIds = [];
const categoryIds = [];
let sequence = 0;

const request = async (pathname, { method = "GET", token, body } = {}) => {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
};

const makeProduct = async (stock = 10, category = new mongoose.Types.ObjectId()) => {
  sequence += 1;
  const product = await Product.create({
    name: `Inventory Product ${suffix}-${sequence}`,
    slug: `inventory-${suffix}-${sequence}`,
    description: "Disposable product created by the inventory tests.",
    brand: "Samverse Test",
    category,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/inventory/${suffix}-${sequence}-${index}.jpg`,
      publicId: `inventory-${suffix}-${sequence}-${index}`,
    })),
    mrp: 1000,
    price: 900,
    stock,
    status: "active",
  });
  productIds.push(product._id);
  return product;
};

const makeVariant = async (product, storage, stock) => {
  const variant = await Variant.create({
    product: product._id,
    sku: `inventory-${suffix}-${sequence}-${storage}`,
    attributes: { storage },
    mrp: product.mrp,
    price: product.price,
    stock,
    status: "active",
  });
  variantIds.push(variant._id);
  return variant;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), Product.init()]);

  const [admin, shopper] = await Promise.all([
    User.create({
      name: "Inventory Admin",
      email: `inventory-admin-${suffix}@samverse.test`,
      phone: null,
      passwordHash: "not-a-real-hash",
      emailVerified: true,
      role: "admin",
    }),
    User.create({
      name: "Inventory Shopper",
      email: `inventory-shopper-${suffix}@samverse.test`,
      phone: null,
      passwordHash: "not-a-real-hash",
      emailVerified: true,
    }),
  ]);
  userIds.push(admin._id, shopper._id);
  adminToken = signToken(admin);
  shopperToken = signToken(shopper);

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
  await Variant.deleteMany({ _id: { $in: variantIds } });
  await Category.deleteMany({ _id: { $in: categoryIds } });
  await User.deleteMany({ _id: { $in: userIds } });
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("stock edit updates a product without options", async () => {
  const product = await makeProduct(10);
  const { status, json } = await request(`/admin/products/${product._id}/stock`, {
    method: "PATCH",
    token: adminToken,
    body: { stock: 7 },
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.product.stock, 7);
  assert.equal((await Product.findById(product._id)).stock, 7);
});

test("stock responses keep the product category name", async () => {
  const category = await Category.create({
    name: `Inventory Category ${suffix}`,
    slug: `inventory-category-${suffix}`,
  });
  categoryIds.push(category._id);
  const product = await makeProduct(10, category._id);
  const variant = await makeVariant(product, "256GB", 3);

  const productPatch = await request(`/admin/products/${product._id}/stock`, {
    method: "PATCH",
    token: adminToken,
    body: { stock: 7 },
  });
  assert.equal(productPatch.status, 200, JSON.stringify(productPatch.json));
  assert.equal(productPatch.json.product.categoryName, category.name);

  const variantPatch = await request(
    `/admin/products/${product._id}/variants/${variant._id}/stock`,
    { method: "PATCH", token: adminToken, body: { stock: 4 } },
  );
  assert.equal(variantPatch.status, 200, JSON.stringify(variantPatch.json));
  assert.equal(variantPatch.json.product.categoryName, category.name);
});

test("stock edit moves the single option's stock with the product", async () => {
  const product = await makeProduct(10);
  const variant = await makeVariant(product, "256GB", 3);
  const { status, json } = await request(`/admin/products/${product._id}/stock`, {
    method: "PATCH",
    token: adminToken,
    body: { stock: 8 },
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal((await Product.findById(product._id)).stock, 8);
  assert.equal((await Variant.findById(variant._id)).stock, 8);
});

test("a product with several options is refused with a readable message", async () => {
  const product = await makeProduct(10);
  await makeVariant(product, "128GB", 2);
  await makeVariant(product, "256GB", 4);
  const { status, json } = await request(`/admin/products/${product._id}/stock`, {
    method: "PATCH",
    token: adminToken,
    body: { stock: 99 },
  });
  assert.equal(status, 409);
  assert.match(json.message, /several options/i);
  assert.equal((await Product.findById(product._id)).stock, 10);
});

test("option stock edit updates one option and the product total", async () => {
  const product = await makeProduct(10);
  const first = await makeVariant(product, "128GB", 2);
  const second = await makeVariant(product, "256GB", 4);

  const { status, json } = await request(
    `/admin/products/${product._id}/variants/${first._id}/stock`,
    { method: "PATCH", token: adminToken, body: { stock: 9 } },
  );
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal((await Variant.findById(first._id)).stock, 9);
  assert.equal((await Variant.findById(second._id)).stock, 4);
  assert.equal((await Product.findById(product._id)).stock, 13);
  assert.equal(json.product.stock, 13);
  assert.equal(json.product.variants.length, 2);
});

test("option stock edit validates the number and the option", async () => {
  const product = await makeProduct(10);
  const variant = await makeVariant(product, "256GB", 3);
  const other = await makeProduct(5);
  const otherVariant = await makeVariant(other, "256GB", 1);

  for (const stock of [-2, 1.5, "abc"]) {
    const { status } = await request(
      `/admin/products/${product._id}/variants/${variant._id}/stock`,
      { method: "PATCH", token: adminToken, body: { stock } },
    );
    assert.equal(status, 400, `stock ${stock} should be rejected`);
  }

  const wrongProduct = await request(
    `/admin/products/${product._id}/variants/${otherVariant._id}/stock`,
    { method: "PATCH", token: adminToken, body: { stock: 2 } },
  );
  assert.equal(wrongProduct.status, 404);

  const shopper = await request(
    `/admin/products/${product._id}/variants/${variant._id}/stock`,
    { method: "PATCH", token: shopperToken, body: { stock: 2 } },
  );
  assert.equal(shopper.status, 403);
  assert.equal((await Variant.findById(variant._id)).stock, 3);
});

test("stock edit validates the number and stays admin only", async () => {
  const product = await makeProduct(10);

  for (const stock of [-1, 2.5, "abc"]) {
    const { status } = await request(`/admin/products/${product._id}/stock`, {
      method: "PATCH",
      token: adminToken,
      body: { stock },
    });
    assert.equal(status, 400, `stock ${stock} should be rejected`);
  }

  const shopper = await request(`/admin/products/${product._id}/stock`, {
    method: "PATCH",
    token: shopperToken,
    body: { stock: 3 },
  });
  assert.equal(shopper.status, 403);

  const missing = await request(`/admin/products/${new mongoose.Types.ObjectId()}/stock`, {
    method: "PATCH",
    token: adminToken,
    body: { stock: 3 },
  });
  assert.equal(missing.status, 404);
});
