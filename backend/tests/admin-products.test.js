const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const Category = require("../src/models/categoryModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();

let server;
let baseUrl;
let adminToken;
let sequence = 0;
const userIds = [];
const categoryIds = [];
const productIds = [];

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

const makeProduct = async (status = "active") => {
  sequence += 1;
  const category = await Category.create({
    name: `Admin List Category ${suffix}-${sequence}`,
    slug: `admin-list-cat-${suffix}-${sequence}`,
    status: "active",
  });
  categoryIds.push(category._id);
  const product = await Product.create({
    name: `Admin List Product ${suffix}-${sequence}`,
    slug: `admin-list-${suffix}-${sequence}`,
    description: "Disposable product created by the admin list tests.",
    brand: "Samverse Test",
    category: category._id,
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/admin-list/${suffix}-${sequence}-${index}.jpg`,
      publicId: `admin-list-${suffix}-${sequence}-${index}`,
    })),
    mrp: 1000,
    price: 900,
    stock: 10,
    status,
  });
  productIds.push(product._id);
  return product;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), Product.init(), Category.init()]);

  const admin = await User.create({
    name: "Admin List Admin",
    email: `admin-list-admin-${suffix}@samverse.test`,
    phone: null,
    passwordHash: "not-a-real-hash",
    emailVerified: true,
    role: "admin",
  });
  userIds.push(admin._id);
  adminToken = signToken(admin);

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
  await Category.deleteMany({ _id: { $in: categoryIds } });
  await User.deleteMany({ _id: { $in: userIds } });
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

const ids = (json) => json.products.map((product) => String(product._id)).sort();
const search = encodeURIComponent(`Admin List Product ${suffix}`);

test("admin product lists include unlisted products without exposing them in the storefront", async () => {
  const active = await makeProduct("active");
  const unlisted = await makeProduct("unlisted");
  const deleted = await makeProduct("deleted");

  const byDefault = await request(`/admin/products?search=${search}&limit=50`, {
    token: adminToken,
  });
  assert.equal(byDefault.status, 200, JSON.stringify(byDefault.json));
  assert.deepEqual(ids(byDefault.json), [String(active._id), String(unlisted._id)].sort());

  const activeView = await request(`/admin/products?status=active&search=${search}&limit=50`, {
    token: adminToken,
  });
  assert.equal(activeView.status, 200, JSON.stringify(activeView.json));
  assert.deepEqual(ids(activeView.json), [String(active._id), String(unlisted._id)].sort());

  const unlistedOnly = await request(`/admin/products?status=unlisted&search=${search}&limit=50`, {
    token: adminToken,
  });
  assert.equal(unlistedOnly.status, 200, JSON.stringify(unlistedOnly.json));
  assert.deepEqual(ids(unlistedOnly.json), [String(unlisted._id)]);

  const deletedOnly = await request(`/admin/products?status=deleted&search=${search}&limit=50`, {
    token: adminToken,
  });
  assert.equal(deletedOnly.status, 200, JSON.stringify(deletedOnly.json));
  assert.deepEqual(ids(deletedOnly.json), [String(deleted._id)]);

  const all = await request(`/admin/products?status=all&search=${search}&limit=50`, {
    token: adminToken,
  });
  assert.equal(all.status, 200, JSON.stringify(all.json));
  assert.deepEqual(
    ids(all.json),
    [String(active._id), String(unlisted._id), String(deleted._id)].sort(),
  );

  const storefront = await request(`/products?search=${search}&limit=50`);
  assert.equal(storefront.status, 200, JSON.stringify(storefront.json));
  assert.deepEqual(ids(storefront.json), [String(active._id)]);
});
