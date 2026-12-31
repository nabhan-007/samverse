const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");
const sharp = require("sharp");

const app = require("../src/app");
const Category = require("../src/models/categoryModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const Variant = require("../src/models/variantModel");
const productService = require("../src/services/productService");
const imageStore = require("../src/utils/imageStore");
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

const makeProduct = async (status = "active", overrides = {}) => {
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
    ...overrides,
  });
  productIds.push(product._id);
  return product;
};

const productPatch = (product, extra = {}) => ({
  name: product.name,
  slug: product.slug,
  category: String(product.category),
  images: JSON.stringify(
    product.images.map((image) => ({ url: image.url, publicId: image.publicId })),
  ),
  mrp: product.mrp,
  price: product.price,
  stock: product.stock,
  homePlacement: "none",
  ...extra,
});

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
  await Variant.deleteMany({ product: { $in: productIds } });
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

test("product PATCH keeps codEligible when omitted and updates it when sent", async () => {
  const staysTrue = await makeProduct("active", { codEligible: true });
  let response = await request(`/admin/products/${staysTrue._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(staysTrue),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.product.codEligible, true);
  assert.equal((await Product.findById(staysTrue._id)).codEligible, true);

  const staysFalse = await makeProduct("active", { codEligible: false });
  response = await request(`/admin/products/${staysFalse._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(staysFalse),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.product.codEligible, false);
  assert.equal((await Product.findById(staysFalse._id)).codEligible, false);

  response = await request(`/admin/products/${staysFalse._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(staysFalse, { codEligible: "" }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.product.codEligible, false);
  assert.equal((await Product.findById(staysFalse._id)).codEligible, false);

  const toggled = await makeProduct("active", { codEligible: true });
  response = await request(`/admin/products/${toggled._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(toggled, { codEligible: false }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.product.codEligible, false);
  assert.equal((await Product.findById(toggled._id)).codEligible, false);

  response = await request(`/admin/products/${toggled._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(toggled, { codEligible: "true" }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.product.codEligible, true);
  assert.equal((await Product.findById(toggled._id)).codEligible, true);
});

test("creating a product without codEligible uses the schema default true", async () => {
  const base = await makeProduct();
  sequence += 1;
  const images = [1, 2, 3].map((index) => ({
    url: `https://example.com/default-cod/${suffix}-${sequence}-${index}.jpg`,
    publicId: `default-cod-${suffix}-${sequence}-${index}`,
  }));
  const response = await request("/admin/products", {
    method: "POST",
    token: adminToken,
    body: {
      name: `Default COD Product ${suffix}-${sequence}`,
      slug: `default-cod-${suffix}-${sequence}`,
      category: String(base.category),
      images: JSON.stringify(images),
      mrp: 1000,
      price: 900,
      stock: 5,
      homePlacement: "none",
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  assert.equal(response.json.product.codEligible, true);
  assert.ok(response.json.product._id);
  productIds.push(response.json.product._id);
  assert.equal((await Product.findById(response.json.product._id)).codEligible, true);
});

test("product PATCH never stores or removes forged image publicIds", async (t) => {
  const victim = await makeProduct();
  const product = await makeProduct("active", {
    images: [1, 2, 3, 4].map((index) => ({
      url: `https://example.com/keep-owned/${suffix}-${index}.jpg`,
      publicId: `keep-owned-${suffix}-${index}`,
    })),
  });
  const removed = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  const forged = { url: victim.images[0].url, publicId: victim.images[0].publicId };
  const response = await request(`/admin/products/${product._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(product, {
      images: JSON.stringify([...product.images.slice(0, 3), forged]),
    }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.deepEqual(
    response.json.product.images.map((image) => image.publicId),
    product.images.slice(0, 3).map((image) => image.publicId),
  );
  assert.deepEqual(removed, [product.images[3].publicId]);
  assert.ok(!removed.includes(forged.publicId));
});

test("product PATCH keeps an image another product still references", async (t) => {
  const shared = {
    url: `https://example.com/shared-product/${suffix}.jpg`,
    publicId: `shared-product-${suffix}`,
  };
  const product = await makeProduct("active", {
    images: [shared, ...[1, 2, 3].map((index) => ({
      url: `https://example.com/owned-product/${suffix}-${index}.jpg`,
      publicId: `owned-product-${suffix}-${index}`,
    }))],
  });
  await makeProduct("active", {
    images: [shared, ...[1, 2, 3].map((index) => ({
      url: `https://example.com/other-product/${suffix}-${index}.jpg`,
      publicId: `other-product-${suffix}-${index}`,
    }))],
  });
  const removed = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  const response = await request(`/admin/products/${product._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(product, {
      images: JSON.stringify(product.images.slice(1)),
    }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.deepEqual(removed, []);
  assert.ok(!removed.includes(shared.publicId));
});

test("product delete is soft, ignores body images and never touches storage", async (t) => {
  const product = await makeProduct();
  const removed = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  const response = await request(`/admin/products/${product._id}`, {
    method: "DELETE",
    token: adminToken,
    body: { images: JSON.stringify([{ url: "https://example.com/forged.jpg", publicId: "forged-delete" }]) },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.product.status, "deleted");
  assert.equal((await Product.findById(product._id)).status, "deleted");
  assert.deepEqual(removed, []);

  const missing = await request(`/admin/products/${new mongoose.Types.ObjectId()}`, {
    method: "DELETE",
    token: adminToken,
    body: { images: JSON.stringify([{ url: "https://example.com/forged.jpg", publicId: "forged-delete" }]) },
  });
  assert.equal(missing.status, 404, JSON.stringify(missing.json));
  assert.deepEqual(removed, []);
});

test("a failed product create rollback only discards server-saved files", async (t) => {
  const base = await makeProduct();
  const saved = [];
  const removed = [];
  t.mock.method(imageStore, "save", async () => {
    const image = {
      url: `https://example.com/saved/${suffix}-${saved.length}.jpg`,
      publicId: `saved-${suffix}-${saved.length}`,
    };
    saved.push(image);
    return image;
  });
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  sequence += 1;
  await assert.rejects(
    productService.createProduct(
      {
        name: `Rollback Product ${suffix}-${sequence}`,
        slug: `rollback-${suffix}-${sequence}`,
        category: base.category,
        images: JSON.stringify([
          { url: "https://example.com/client-forged.jpg", publicId: "client-forged-rollback" },
        ]),
        mrp: 1000,
        price: 900,
        stock: 2,
      },
      [{ buffer: Buffer.from("x"), mimetype: "image/jpeg" }],
    ),
    (err) => err.status === 400,
  );
  assert.deepEqual(removed, saved.map((image) => image.publicId));
  assert.ok(!removed.includes("client-forged-rollback"));
});

test("product PATCH collapses duplicate kept image ids before validating count", async (t) => {
  const product = await makeProduct();
  const removed = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  const response = await request(`/admin/products/${product._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(product, {
      images: JSON.stringify([product.images[0], product.images[0], product.images[0]]),
    }),
  });
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.deepEqual(removed, []);
  const stored = await Product.findById(product._id);
  assert.deepEqual(
    stored.images.map((image) => image.publicId),
    product.images.map((image) => image.publicId),
  );
});

test("product PATCH keeps the stored image url when the client sends a spoofed one", async (t) => {
  const product = await makeProduct();
  const removed = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  const response = await request(`/admin/products/${product._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(product, {
      images: JSON.stringify(
        product.images.map((image) => ({
          url: `https://evil.example/${suffix}/${image.publicId}.jpg`,
          publicId: image.publicId,
        })),
      ),
    }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.deepEqual(
    response.json.product.images.map((image) => ({ url: image.url, publicId: image.publicId })),
    product.images.map((image) => ({ url: image.url, publicId: image.publicId })),
  );
  assert.deepEqual(removed, []);
});

test("product PATCH keeps a removed image a variant still references", async (t) => {
  const product = await makeProduct("active", {
    images: [1, 2, 3, 4].map((index) => ({
      url: `https://example.com/variant-keep/${suffix}-${index}.jpg`,
      publicId: `variant-keep-${suffix}-${index}`,
    })),
  });
  await Variant.create({
    product: product._id,
    sku: `variant-keep-${suffix}`,
    attributes: { storage: "128GB" },
    images: [product.images[3]],
    mrp: 1000,
    price: 900,
    stock: 2,
    status: "active",
  });
  const removed = [];
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  const response = await request(`/admin/products/${product._id}`, {
    method: "PATCH",
    token: adminToken,
    body: productPatch(product, {
      images: JSON.stringify(product.images.slice(0, 3)),
    }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.deepEqual(removed, []);
  assert.ok(!removed.includes(product.images[3].publicId));
});

test("product PATCH discards a saved upload when the resulting image count is invalid", async (t) => {
  const product = await makeProduct();
  const added = { url: `https://example.com/added/${suffix}.jpg`, publicId: `added-${suffix}` };
  let saved = 0;
  const removed = [];
  t.mock.method(imageStore, "save", async () => {
    saved += 1;
    return added;
  });
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  const form = new FormData();
  const fields = {
    name: product.name,
    slug: product.slug,
    category: String(product.category),
    images: JSON.stringify([product.images[0]]),
    mrp: String(product.mrp),
    price: String(product.price),
    stock: String(product.stock),
    homePlacement: "none",
  };
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const jpeg = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .jpeg()
    .toBuffer();
  form.append("images", new Blob([jpeg], { type: "image/jpeg" }), "extra.jpg");

  const response = await fetch(`${baseUrl}/admin/products/${product._id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form,
  });
  const json = await response.json().catch(() => ({}));
  assert.equal(response.status, 400, JSON.stringify(json));
  assert.equal(saved, 1);
  assert.deepEqual(removed, [added.publicId]);
  const stored = await Product.findById(product._id);
  assert.deepEqual(
    stored.images.map((image) => image.publicId),
    product.images.map((image) => image.publicId),
  );
});

test("a partial upload failure discards files already saved", async (t) => {
  const product = await makeProduct();
  const partial = {
    url: `https://example.com/partial/${suffix}.jpg`,
    publicId: `partial-${suffix}`,
  };
  let calls = 0;
  const removed = [];
  t.mock.method(imageStore, "save", async () => {
    calls += 1;
    if (calls === 2) throw new Error("storage down");
    return partial;
  });
  t.mock.method(imageStore, "remove", async (publicId) => {
    removed.push(publicId);
  });

  await assert.rejects(
    productService.updateProduct(
      product._id,
      productPatch(product),
      [
        { buffer: Buffer.from("first"), mimetype: "image/jpeg" },
        { buffer: Buffer.from("second"), mimetype: "image/jpeg" },
      ],
    ),
    /storage down/,
  );
  assert.deepEqual(removed, [partial.publicId]);
});
