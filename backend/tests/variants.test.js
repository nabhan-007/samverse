const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");
const sharp = require("sharp");

const app = require("../src/app");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const Variant = require("../src/models/variantModel");
const imageStore = require("../src/utils/imageStore");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();

let server;
let baseUrl;
let adminToken;
let shopperToken;
let sequence = 0;
const productIds = [];
const variantIds = [];
const userIds = [];
const uploadedFiles = [];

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

const makeProduct = async () => {
  sequence += 1;
  const product = await Product.create({
    name: `Variants Product ${suffix}-${sequence}`,
    slug: `variants-${suffix}-${sequence}`,
    description: "Disposable product created by the variants tests.",
    brand: "Samverse Test",
    category: new mongoose.Types.ObjectId(),
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/variants/${suffix}-${sequence}-${index}.jpg`,
      publicId: `variants-${suffix}-${sequence}-${index}`,
    })),
    mrp: 2000,
    price: 1800,
    stock: 10,
    status: "active",
  });
  productIds.push(product._id);
  return product;
};

const makeVariant = async (product, overrides = {}) => {
  sequence += 1;
  const variant = await Variant.create({
    product: product._id,
    sku: `variants-${suffix}-${sequence}`,
    attributes: { storage: "128GB", colour: "Titanium" },
    mrp: product.mrp,
    price: product.price,
    stock: 5,
    status: "active",
    ...overrides,
  });
  variantIds.push(variant._id);
  return variant;
};

const rowFor = (overrides = {}) => ({
  storage: "512GB",
  colour: "Titanium",
  mrp: 2000,
  price: 1800,
  stock: 4,
  ...overrides,
});

const saveVariants = (productId, variants, token = adminToken) =>
  request(`/admin/products/${productId}/variants`, {
    method: "PATCH",
    token,
    body: { variants },
  });

let samplePng;
const uploadImages = async (productId, variantId, token = adminToken, count = 1) => {
  if (!samplePng) {
    samplePng = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 100, b: 50 } },
    })
      .png()
      .toBuffer();
  }
  const form = new FormData();
  for (let index = 0; index < count; index += 1) {
    form.append(
      "images",
      new Blob([samplePng], { type: "image/png" }),
      `variant-${index}.png`,
    );
  }
  const response = await fetch(
    `${baseUrl}/admin/products/${productId}/variants/${variantId}/images`,
    { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form },
  );
  const json = await response.json().catch(() => ({}));
  for (const variant of json.variants || []) {
    for (const image of variant.images || []) {
      if (!uploadedFiles.includes(image.publicId)) uploadedFiles.push(image.publicId);
    }
  }
  return { status: response.status, json };
};

const removeImage = (productId, variantId, publicId, token = adminToken) =>
  request(`/admin/products/${productId}/variants/${variantId}/images`, {
    method: "DELETE",
    token,
    body: { publicId },
  });

const removed = [];
const originalRemove = imageStore.remove;

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  imageStore.remove = async (publicId) => {
    removed.push(publicId);
  };

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), Product.init(), Variant.init()]);

  const [admin, shopper] = await Promise.all([
    User.create({
      name: "Variants Admin",
      email: `variants-admin-${suffix}@samverse.test`,
      phone: null,
      passwordHash: "not-a-real-hash",
      emailVerified: true,
      role: "admin",
    }),
    User.create({
      name: "Variants Shopper",
      email: `variants-shopper-${suffix}@samverse.test`,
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
  imageStore.remove = originalRemove;
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await Product.deleteMany({ _id: { $in: productIds } });
  await Variant.deleteMany({ _id: { $in: variantIds } });
  await User.deleteMany({ _id: { $in: userIds } });
  for (const publicId of uploadedFiles) {
    await fs.unlink(path.join(__dirname, "../uploads/products", path.basename(publicId))).catch(() => {});
  }
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("a colour hex is accepted and stored lowercase", async () => {
  const product = await makeProduct();
  const { status, json } = await saveVariants(product._id, [rowFor({ colourHex: "#1A2B3C" })]);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.variants[0].attributes.colourHex, "#1a2b3c");

  const stored = await Variant.findById(json.variants[0]._id);
  assert.equal(stored.attributes.colourHex, "#1a2b3c");
});

test("a colour hex that is not #rrggbb is rejected", async () => {
  const product = await makeProduct();
  const { status, json } = await saveVariants(product._id, [rowFor({ colourHex: "#12345" })]);
  assert.equal(status, 400, JSON.stringify(json));
  assert.equal(json.message, "Colour hex must look like #1a2b3c");
});

test("an empty colour hex is allowed", async () => {
  const product = await makeProduct();
  const { status, json } = await saveVariants(product._id, [rowFor({ colourHex: "" })]);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.variants[0].attributes.colourHex, "");
});

test("an option image must belong to the product", async () => {
  const product = await makeProduct();
  const { status, json } = await saveVariants(product._id, [
    rowFor({ images: [{ url: "https://example.com/other.jpg", publicId: `other-${suffix}` }] }),
  ]);
  assert.equal(status, 400, JSON.stringify(json));
  assert.equal(json.message, "That image does not belong to this product");
});

test("uploading images appends them to one option", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, { images: [] });

  const { status, json } = await uploadImages(product._id, variant._id, adminToken, 3);
  assert.equal(status, 200, JSON.stringify(json));
  const updated = json.variants.find((row) => String(row._id) === String(variant._id));
  assert.equal(updated.images.length, 3);

  const stored = await Variant.findById(variant._id);
  assert.equal(stored.images.length, 3);
});

test("uploading a single image to an empty option is allowed", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, { images: [] });

  const { status, json } = await uploadImages(product._id, variant._id, adminToken, 1);
  assert.equal(status, 200, JSON.stringify(json));
  const updated = json.variants.find((row) => String(row._id) === String(variant._id));
  assert.equal(updated.images.length, 1);
  const stored = await Variant.findById(variant._id);
  assert.equal(stored.images.length, 1);
});

test("uploading images removes the objects it saved when a later save fails", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, { images: [] });
  const originalSave = imageStore.save;
  const fake = { url: "https://example.com/partial.jpg", publicId: `partial-${suffix}` };
  let calls = 0;
  imageStore.save = async () => {
    calls += 1;
    if (calls > 1) throw new Error("storage down");
    return fake;
  };
  removed.length = 0;
  try {
    const { status } = await uploadImages(product._id, variant._id, adminToken, 3);
    assert.equal(status, 500);
  } finally {
    imageStore.save = originalSave;
  }

  assert.deepEqual(removed, [fake.publicId]);
  const stored = await Variant.findById(variant._id);
  assert.equal(stored.images.length, 0);
});

test("saving an option keeps the images it uploaded", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, { images: [] });
  await uploadImages(product._id, variant._id, adminToken, 3);
  const stored = await Variant.findById(variant._id);
  const own = stored.images.map((image) => ({ url: image.url, publicId: image.publicId }));

  const { status, json } = await saveVariants(product._id, [
    rowFor({ _id: String(variant._id), images: own }),
  ]);
  assert.equal(status, 200, JSON.stringify(json));
  const updated = json.variants.find((row) => String(row._id) === String(variant._id));
  assert.deepEqual(
    updated.images.map((image) => image.publicId),
    own.map((image) => image.publicId),
  );
});

test("saving one or two option images is allowed", async () => {
  const product = await makeProduct();
  const two = product.images.slice(0, 2);

  let result = await saveVariants(product._id, [rowFor({ images: two })]);
  assert.equal(result.status, 200, JSON.stringify(result.json));
  assert.deepEqual(
    result.json.variants[0].images.map((image) => image.publicId),
    two.map((image) => image.publicId),
  );

  // Duplicates collapse before saving, so three references to one image store one.
  const duplicate = product.images[0];
  result = await saveVariants(product._id, [
    rowFor({ images: [duplicate, duplicate, duplicate] }),
  ]);
  assert.equal(result.status, 200, JSON.stringify(result.json));
  assert.deepEqual(
    result.json.variants[0].images.map((image) => image.publicId),
    [duplicate.publicId],
  );
});

test("saving an empty image list stores no option images", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, { images: [] });

  const { status, json } = await saveVariants(product._id, [
    rowFor({ _id: String(variant._id), images: [] }),
  ]);
  assert.equal(status, 200, JSON.stringify(json));
  const updated = json.variants.find((row) => String(row._id) === String(variant._id));
  assert.deepEqual(updated.images, []);
  const stored = await Variant.findById(variant._id);
  assert.deepEqual(stored.images, []);

  // A new option with no images is stored empty too, not given the product gallery.
  const created = await saveVariants(product._id, [
    rowFor({ _id: String(variant._id), storage: "128GB", images: [] }),
    rowFor({ storage: "512GB", images: [] }),
  ]);
  assert.equal(created.status, 200, JSON.stringify(created.json));
  for (const row of created.json.variants) assert.deepEqual(row.images, []);
});

test("an option cannot pass ten images", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, {
    images: Array.from({ length: 9 }, (_, index) => ({
      url: `https://example.com/cap/${suffix}-${index}.jpg`,
      publicId: `cap-${suffix}-${index}`,
    })),
  });

  const { status, json } = await uploadImages(product._id, variant._id, adminToken, 2);
  assert.equal(status, 400, JSON.stringify(json));
  assert.equal(json.message, "An option can have at most 10 images");
});

test("only an admin can upload option images", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, { images: [] });

  const { status, json } = await uploadImages(product._id, variant._id, shopperToken, 1);
  assert.equal(status, 403, JSON.stringify(json));
});

test("removing an option image can leave fewer than three", async () => {
  const product = await makeProduct();
  const variant = await makeVariant(product, { images: product.images });
  removed.length = 0;

  const { status, json } = await removeImage(product._id, variant._id, product.images[0].publicId);
  assert.equal(status, 200, JSON.stringify(json));
  const stored = await Variant.findById(variant._id);
  assert.deepEqual(
    stored.images.map((image) => image.publicId),
    product.images.slice(1).map((image) => image.publicId),
  );
  assert.deepEqual(removed, []);
});

test("removing an option image keeps an object the product still uses", async () => {
  const product = await makeProduct();
  const shared = product.images[0];
  const extras = [1, 2, 3].map((index) => ({
    url: `https://example.com/keep/${suffix}-${index}.jpg`,
    publicId: `keep-${suffix}-${index}`,
  }));
  const variant = await makeVariant(product, { images: [shared, ...extras] });
  removed.length = 0;

  const { status, json } = await removeImage(product._id, variant._id, shared.publicId);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.variants.find((row) => String(row._id) === String(variant._id)).images.length, 3);
  assert.deepEqual(removed, []);
});

test("removing an option image keeps an object another option still uses", async () => {
  const product = await makeProduct();
  const shared = { url: `https://example.com/shared/${suffix}.jpg`, publicId: `shared-${suffix}` };
  const extras = (prefix) =>
    [1, 2, 3].map((index) => ({
      url: `https://example.com/${prefix}/${suffix}-${index}.jpg`,
      publicId: `${prefix}-${suffix}-${index}`,
    }));
  const first = await makeVariant(product, { images: [shared, ...extras("first")] });
  await makeVariant(product, {
    images: [shared, ...extras("second")],
    attributes: { storage: "256GB", colour: "Titanium" },
  });
  removed.length = 0;

  const { status } = await removeImage(product._id, first._id, shared.publicId);
  assert.equal(status, 200);
  assert.deepEqual(removed, []);
});

test("removing the last reference to an option image unlinks the object", async () => {
  const product = await makeProduct();
  const own = { url: `https://example.com/own/${suffix}.jpg`, publicId: `own-${suffix}` };
  const extras = [1, 2, 3].map((index) => ({
    url: `https://example.com/own-extra/${suffix}-${index}.jpg`,
    publicId: `own-extra-${suffix}-${index}`,
  }));
  const variant = await makeVariant(product, { images: [own, ...extras] });
  removed.length = 0;

  const { status } = await removeImage(product._id, variant._id, own.publicId);
  assert.equal(status, 200);
  assert.deepEqual(removed, [own.publicId]);
});

test("a failed object delete does not fail the request", async () => {
  const product = await makeProduct();
  const own = { url: `https://example.com/own2/${suffix}.jpg`, publicId: `own2-${suffix}` };
  const extras = [1, 2, 3].map((index) => ({
    url: `https://example.com/own2-extra/${suffix}-${index}.jpg`,
    publicId: `own2-extra-${suffix}-${index}`,
  }));
  const variant = await makeVariant(product, { images: [own, ...extras] });
  const recorder = imageStore.remove;
  imageStore.remove = async () => {
    throw new Error("storage down");
  };
  try {
    const { status } = await removeImage(product._id, variant._id, own.publicId);
    assert.equal(status, 200);
  } finally {
    imageStore.remove = recorder;
  }

  const stored = await Variant.findById(variant._id);
  assert.equal(stored.images.length, 3);
});

test("options with the same storage in different colours get different SKUs", async () => {
  const product = await makeProduct();
  const { status, json } = await saveVariants(product._id, [
    rowFor({ storage: "256GB", colour: "Blue" }),
    rowFor({ storage: "256GB", colour: "Red" }),
  ]);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.variants.length, 2);
  const skus = json.variants.map((variant) => variant.sku);
  assert.equal(new Set(skus).size, 2);
  for (const variant of json.variants) {
    const colour = variant.attributes.colour.toLowerCase();
    assert.ok(variant.sku.includes(colour), `${variant.sku} should include ${colour}`);
  }
  assert.equal(await Variant.countDocuments({ product: product._id }), 2);
});

test("colours that differ only in punctuation get distinct SKUs", async () => {
  const product = await makeProduct();
  const { status, json } = await saveVariants(product._id, [
    rowFor({ storage: "256GB", colour: "Midnight Blue" }),
    rowFor({ storage: "256GB", colour: "Midnight-Blue" }),
  ]);
  assert.equal(status, 200, JSON.stringify(json));
  const skus = json.variants.map((variant) => variant.sku);
  assert.equal(new Set(skus).size, 2);
  assert.equal(await Variant.countDocuments({ product: product._id }), 2);
});

test("a blank stock is refused instead of saved as zero", async () => {
  const product = await makeProduct();
  const { status, json } = await saveVariants(product._id, [rowFor({ stock: "" })]);
  assert.equal(status, 400, JSON.stringify(json));
  assert.equal(json.message, "Stock is required");
  assert.equal(await Variant.countDocuments({ product: product._id }), 0);
});

test("option prices must be whole rupee amounts", async () => {
  const product = await makeProduct();
  const price = await saveVariants(product._id, [rowFor({ price: 1799.5 })]);
  assert.equal(price.status, 400, JSON.stringify(price.json));
  assert.equal(price.json.message, "Selling price must be a whole rupee amount");
  const mrp = await saveVariants(product._id, [rowFor({ mrp: 1999.5 })]);
  assert.equal(mrp.status, 400, JSON.stringify(mrp.json));
  assert.equal(mrp.json.message, "MRP must be a whole rupee amount");
});

test("an existing option is matched regardless of case and whitespace", async () => {
  const product = await makeProduct();
  const existing = await makeVariant(product, {
    attributes: { storage: "128gb", colour: "titanium" },
  });
  const { status, json } = await saveVariants(product._id, [
    rowFor({ storage: "128GB", colour: "Titanium" }),
  ]);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.variants.length, 1);
  assert.equal(String(json.variants[0]._id), String(existing._id));
  assert.equal(json.variants[0].attributes.storage, "128GB");
  assert.equal(json.variants[0].attributes.colour, "Titanium");
  const stored = await Variant.findById(existing._id);
  assert.equal(stored.status, "active");
  assert.equal(stored.attributes.storage, "128GB");
  assert.equal(stored.attributes.colour, "Titanium");
});

test("a failed option save leaves every earlier change untouched", async () => {
  const product = await makeProduct();
  const existing = await makeVariant(product, {
    attributes: { storage: "128GB", colour: "Titanium" },
    price: 1800,
  });
  const other = await makeProduct();
  const foreign = await makeVariant(other, {
    sku: `sv-${product.slug}-1tb-blue`,
    attributes: { storage: "1TB", colour: "Blue" },
  });

  const { status } = await saveVariants(product._id, [
    rowFor({ _id: String(existing._id), storage: "128GB", colour: "Titanium", price: 1500 }),
    rowFor({ storage: "1TB", colour: "Blue", price: 1600 }),
  ]);

  assert.notEqual(status, 200);
  const stored = await Variant.findById(existing._id);
  assert.equal(stored.price, 1800);
  assert.equal(stored.attributes.storage, "128GB");
  assert.equal(stored.attributes.colour, "Titanium");
  assert.equal(await Variant.countDocuments({ product: product._id, status: "active" }), 1);
  const storedProduct = await Product.findById(product._id);
  assert.equal(storedProduct.price, 1800);
  assert.equal(storedProduct.stock, 10);
  assert.equal(foreign.sku, `sv-${product.slug}-1tb-blue`);
});

test("unknown products and options are 404s", async () => {
  const product = await makeProduct();
  const other = await makeProduct();
  const foreign = await makeVariant(other);

  let result = await uploadImages(new mongoose.Types.ObjectId(), foreign._id, adminToken, 1);
  assert.equal(result.status, 404, JSON.stringify(result.json));

  result = await uploadImages(product._id, new mongoose.Types.ObjectId(), adminToken, 1);
  assert.equal(result.status, 404, JSON.stringify(result.json));

  result = await uploadImages(product._id, foreign._id, adminToken, 1);
  assert.equal(result.status, 404, JSON.stringify(result.json));

  result = await removeImage(new mongoose.Types.ObjectId(), foreign._id, "missing");
  assert.equal(result.status, 404, JSON.stringify(result.json));

  result = await removeImage(product._id, foreign._id, "missing");
  assert.equal(result.status, 404, JSON.stringify(result.json));
});
