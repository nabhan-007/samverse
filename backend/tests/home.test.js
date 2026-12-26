const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, beforeEach, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const HomeConfig = require("../src/models/homeConfigModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();

let server;
let baseUrl;
let adminToken;
let sequence = 0;
const userIds = [];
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

const makeProduct = async (overrides = {}) => {
  sequence += 1;
  const product = await Product.create({
    name: `Home Product ${suffix}-${sequence}`,
    slug: `home-${suffix}-${sequence}`,
    description: "Disposable product created by the home tests.",
    brand: "Samverse Test",
    category: new mongoose.Types.ObjectId(),
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/home/${suffix}-${sequence}-${index}.jpg`,
      publicId: `home-${suffix}-${sequence}-${index}`,
    })),
    mrp: 1000,
    price: 900,
    stock: 10,
    status: "active",
    ...overrides,
  });
  productIds.push(product._id);
  return product;
};

const fullSections = (overrides = {}) => ({
  hero: [],
  deal: [],
  featured: [],
  bestseller: [],
  ...overrides,
});

const saveHome = (body) => request("/admin/home", { method: "PUT", token: adminToken, body });

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), Product.init(), HomeConfig.init()]);

  const admin = await User.create({
    name: "Home Admin",
    email: `home-admin-${suffix}@samverse.test`,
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

beforeEach(async () => {
  await Product.updateMany(
    { _id: { $in: productIds } },
    { $set: { homePlacement: "none", homeRank: 0, dealEndsAt: null } },
  );
  await HomeConfig.updateOne(
    { key: "home" },
    { $set: { featured: 4, bestseller: 4 } },
    { upsert: true },
  );
});

after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await HomeConfig.deleteOne({ key: "home" });
  await Product.deleteMany({ _id: { $in: productIds } });
  await User.deleteMany({ _id: { $in: userIds } });
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("partial or malformed home payloads are rejected without changing placements", async () => {
  const dealEndsAt = new Date(Date.now() + 60 * 60 * 1000);
  const p1 = await makeProduct({
    homePlacement: "deal",
    homeRank: 1,
    dealEndsAt,
  });
  const p2 = await makeProduct({ homePlacement: "featured", homeRank: 1 });

  const partial = await saveHome({ sections: { featured: [String(p1._id)] } });
  assert.equal(partial.status, 400, JSON.stringify(partial.json));

  const malformed = await saveHome({
    sections: fullSections({ hero: null }),
    limits: { featured: 5, bestseller: 5 },
  });
  assert.equal(malformed.status, 400, JSON.stringify(malformed.json));

  const badLimits = await saveHome({
    sections: fullSections({ featured: [String(p1._id)] }),
    limits: "fast",
  });
  assert.equal(badLimits.status, 400, JSON.stringify(badLimits.json));

  const storedP1 = await Product.findById(p1._id);
  assert.equal(storedP1.homePlacement, "deal");
  assert.equal(storedP1.dealEndsAt.getTime(), dealEndsAt.getTime());
  const storedP2 = await Product.findById(p2._id);
  assert.equal(storedP2.homePlacement, "featured");
  assert.equal(storedP2.homeRank, 1);
});

test("unknown, inactive or duplicate products are rejected without partial saves", async () => {
  const active = await makeProduct();
  const inactive = await makeProduct({ status: "unlisted" });

  const unknown = await saveHome({
    sections: fullSections({ featured: [String(new mongoose.Types.ObjectId())] }),
    limits: { featured: 4, bestseller: 4 },
  });
  assert.equal(unknown.status, 400, JSON.stringify(unknown.json));

  const unlisted = await saveHome({
    sections: fullSections({ featured: [String(inactive._id)] }),
    limits: { featured: 4, bestseller: 4 },
  });
  assert.equal(unlisted.status, 400, JSON.stringify(unlisted.json));

  const duplicate = await saveHome({
    sections: fullSections({
      featured: [String(active._id)],
      bestseller: [String(active._id)],
    }),
    limits: { featured: 4, bestseller: 4 },
  });
  assert.equal(duplicate.status, 400, JSON.stringify(duplicate.json));

  const stored = await Product.findById(active._id);
  assert.equal(stored.homePlacement, "none");
});

test("saving clears stale deal deadlines and preserves omitted limits", async () => {
  const dealEndsAt = new Date(Date.now() + 60 * 60 * 1000);
  const movedFromDeal = await makeProduct({
    homePlacement: "deal",
    homeRank: 1,
    dealEndsAt,
  });
  const droppedDeal = await makeProduct({
    homePlacement: "deal",
    homeRank: 1,
    dealEndsAt,
  });
  const promoted = await makeProduct();

  await HomeConfig.updateOne(
    { key: "home" },
    { $set: { featured: 7, bestseller: 9 } },
  );

  const saved = await saveHome({
    sections: fullSections({
      hero: [String(promoted._id)],
      featured: [String(movedFromDeal._id)],
    }),
    limits: { featured: 5 },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.equal(saved.json.limits.featured, 5);
  assert.equal(saved.json.limits.bestseller, 9);
  assert.deepEqual(
    saved.json.sections.hero.map((product) => String(product._id)),
    [String(promoted._id)],
  );
  assert.deepEqual(
    saved.json.sections.featured.map((product) => String(product._id)),
    [String(movedFromDeal._id)],
  );

  const moved = await Product.findById(movedFromDeal._id);
  assert.equal(moved.homePlacement, "featured");
  assert.equal(moved.dealEndsAt, null);
  assert.equal(moved.homeRank, 1);

  const dropped = await Product.findById(droppedDeal._id);
  assert.equal(dropped.homePlacement, "none");
  assert.equal(dropped.dealEndsAt, null);
  assert.equal(dropped.homeRank, 0);

  const noLimits = await saveHome({
    sections: fullSections({ featured: [String(promoted._id)] }),
  });
  assert.equal(noLimits.status, 200, JSON.stringify(noLimits.json));
  assert.equal(noLimits.json.limits.featured, 5);
  assert.equal(noLimits.json.limits.bestseller, 9);
});

test("a failed save rolls back product placements", async () => {
  const p1 = await makeProduct();

  const originalUpdateOne = HomeConfig.updateOne;
  HomeConfig.updateOne = async () => {
    throw new Error("home config down");
  };
  let status;
  try {
    ({ status } = await saveHome({
      sections: fullSections({ featured: [String(p1._id)] }),
      limits: { featured: 4, bestseller: 4 },
    }));
  } finally {
    HomeConfig.updateOne = originalUpdateOne;
  }

  assert.notEqual(status, 200);
  const stored = await Product.findById(p1._id);
  assert.equal(stored.homePlacement, "none");
  assert.equal(stored.homeRank, 0);
  const config = await HomeConfig.findOne({ key: "home" }).lean();
  assert.equal(config.featured, 4);
  assert.equal(config.bestseller, 4);
});
