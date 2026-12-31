const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const zlib = require("node:zlib");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const app = require("../src/app");
const Order = require("../src/models/orderModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const Variant = require("../src/models/variantModel");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();

let server;
let baseUrl;
let owner;
let other;
let admin;
let ownerToken;
let otherToken;
let adminToken;
let product;
const orderIds = [];
const productIds = [];
const variantIds = [];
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

const makeCancelScenario = async (status = "placed") => {
  sequence += 1;
  const stockProduct = await Product.create({
    name: `Cancel Product ${suffix}-${sequence}`,
    slug: `cancel-${suffix}-${sequence}`,
    description: "Disposable product created by the order cancel tests.",
    brand: "Samverse Test",
    category: new mongoose.Types.ObjectId(),
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/cancel/${suffix}-${sequence}-${index}.jpg`,
      publicId: `cancel-${suffix}-${sequence}-${index}`,
    })),
    mrp: 1000,
    price: 900,
    stock: 10,
    status: "active",
  });
  productIds.push(stockProduct._id);

  const variant = await Variant.create({
    product: stockProduct._id,
    sku: `cancel-${suffix}-${sequence}`,
    attributes: { storage: "256GB", colour: "Blue" },
    mrp: 1000,
    price: 900,
    stock: 5,
  });
  variantIds.push(variant._id);

  const order = await Order.create({
    orderRef: `SV-CANCEL-${suffix}-${sequence}`,
    user: owner._id,
    status,
    statusHistory: [{ status: "placed", at: new Date() }],
    items: [
      { product: stockProduct._id, name: "Cancel Plain", price: 400, quantity: 2, lineTotal: 800 },
      {
        product: stockProduct._id,
        variant: variant._id,
        variantLabel: "256GB Blue",
        name: "Cancel Variant",
        price: 900,
        quantity: 1,
        lineTotal: 900,
      },
    ],
    address: { name: "Cancel Test", city: "Kochi", state: "Kerala", pin: "682001" },
    subtotal: 1700,
    totalDiscount: 0,
    total: 1700,
  });
  orderIds.push(order._id);
  return { stockProduct, variant, order };
};

const stockOf = async (model, id) => (await model.findById(id).select("stock")).stock;

const decodeLiteral = (inner) => {
  let out = "";
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = inner[++i];
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next === "\n") continue;
    else if (next === "\r") {
      if (inner[i + 1] === "\n") i += 1;
    } else if (next >= "0" && next <= "7") {
      let oct = next;
      while (oct.length < 3 && inner[i + 1] >= "0" && inner[i + 1] <= "7") oct += inner[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += next;
  }
  return out;
};

const decodeHex = (hex) => {
  const clean = hex.replace(/\s+/g, "");
  if (clean.startsWith("FEFF")) {
    let out = "";
    for (let i = 4; i + 3 < clean.length; i += 4) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
    }
    return out;
  }
  return Buffer.from(clean, "hex").toString("latin1");
};

const extractPdfTokens = (buffer) => {
  const source = buffer.toString("latin1");
  const contents = [];
  let pos = 0;
  while (pos < source.length) {
    const start = source.indexOf("stream", pos);
    if (start === -1) break;
    let dataStart = start + 6;
    if (source[dataStart] === "\r") dataStart += 1;
    if (source[dataStart] === "\n") dataStart += 1;
    const end = source.indexOf("endstream", dataStart);
    if (end === -1) break;
    const raw = buffer.subarray(dataStart, end);
    let decoded = raw;
    try {
      decoded = zlib.inflateSync(raw);
    } catch {
      // Uncompressed content stream.
    }
    contents.push(decoded.toString("latin1"));
    pos = end + 9;
  }

  const tokens = [];
  const op =
    /(\((?:\\[\s\S]|[^\\()])*\))\s*Tj|\[((?:\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]+>|[^\]])*)\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj/g;
  for (const content of contents) {
    let match;
    while ((match = op.exec(content))) {
      if (match[1]) tokens.push(decodeLiteral(match[1].slice(1, -1)));
      else if (match[2]) {
        const parts = [];
        const item = /\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]+>/g;
        let piece;
        while ((piece = item.exec(match[2]))) {
          if (piece[0].startsWith("(")) parts.push(decodeLiteral(piece[0].slice(1, -1)));
          else parts.push(decodeHex(piece[0].slice(1, -1)));
        }
        tokens.push(parts.join(""));
      } else if (match[3]) tokens.push(decodeHex(match[3]));
    }
  }
  return tokens;
};

const findSequence = (tokens, sequence) => {
  for (let i = 0; i + sequence.length <= tokens.length; i += 1) {
    let ok = true;
    for (let j = 0; j < sequence.length; j += 1) {
      if (tokens[i + j] !== sequence[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
};

const makeOrder = async (user, ref, createdAt, extra = {}) => {
  const order = await Order.create({
    orderRef: ref,
    user: user._id,
    ...extra,
    items: [
      {
        product: product._id,
        name: product.name,
        mrp: 500,
        price: 400,
        quantity: 1,
        lineTotal: 400,
      },
    ],
    address: { name: "List Test", city: "Kochi", state: "Kerala", pin: "682001" },
    subtotal: 400,
    totalDiscount: 0,
    total: 400,
    createdAt,
    updatedAt: createdAt,
  });
  orderIds.push(order._id);
  return order;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");

  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), Product.init(), Order.init()]);

  [owner, other] = await Promise.all(
    ["owner", "other"].map((tag, index) =>
      User.create({
        name: `Order List ${tag}`,
        email: `order-list-${tag}-${suffix}@samverse.test`,
        phone: null,
        passwordHash: "not-a-real-hash",
        emailVerified: true,
      }),
    ),
  );
  ownerToken = signToken(owner);
  otherToken = signToken(other);

  admin = await User.create({
    name: "Order Admin",
    email: `order-admin-${suffix}@samverse.test`,
    phone: null,
    passwordHash: "not-a-real-hash",
    emailVerified: true,
    role: "admin",
  });
  adminToken = signToken(admin);

  product = await Product.create({
    name: `Order List Product ${suffix}`,
    slug: `order-list-${suffix}`,
    description: "Disposable product created by the order list test suite.",
    brand: "Samverse Test",
    category: new mongoose.Types.ObjectId(),
    images: [1, 2, 3].map((index) => ({
      url: `https://example.com/order-list/${suffix}-${index}.jpg`,
      publicId: `order-list-${suffix}-${index}`,
    })),
    mrp: 500,
    price: 400,
    stock: 10,
    status: "active",
  });

  const base = new Date("2026-12-01T10:00:00.000Z").getTime();
  // Newest first, and both share the suffix so search must still be partial.
  await makeOrder(owner, `SV-LIST-${suffix}-OLD`, new Date(base));
  await makeOrder(owner, `SV-LIST-${suffix}-MID`, new Date(base + 60_000), {
    status: "shipped",
    statusHistory: [
      { status: "placed", at: new Date(base + 60_000) },
      { status: "shipped", at: new Date(base + 90_000) },
    ],
  });
  await makeOrder(owner, `SV-LIST-${suffix}-NEW`, new Date(base + 120_000));
  await makeOrder(other, `SV-LIST-${suffix}-OTHER`, new Date(base + 180_000));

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
  await Order.deleteMany({ _id: { $in: orderIds } });
  await User.deleteMany({ email: new RegExp(suffix) });
  await Product.deleteMany({ _id: { $in: productIds } });
  await Product.deleteMany({ _id: product?._id });
  await Variant.deleteMany({ _id: { $in: variantIds } });
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("order list returns only the caller's orders, newest first", async () => {
  const { status, json } = await request("/user/orders", { token: ownerToken });
  assert.equal(status, 200, JSON.stringify(json));

  const refs = json.data.orders.map((order) => order.orderRef);
  assert.deepEqual(refs, [`SV-LIST-${suffix}-NEW`, `SV-LIST-${suffix}-MID`, `SV-LIST-${suffix}-OLD`]);
  assert.ok(!refs.includes(`SV-LIST-${suffix}-OTHER`), "another user's order leaked");

  const [first] = json.data.orders;
  assert.equal(first.status, "placed");
  assert.equal(first.total, 400);
  assert.equal(first.items[0].image, `https://example.com/order-list/${suffix}-1.jpg`);
});

test("order search matches a partial reference regardless of case", async () => {
  const hit = await request(`/user/orders?search=${suffix.slice(-4).toUpperCase()}-mid`, { token: ownerToken });
  assert.equal(hit.status, 200, JSON.stringify(hit.json));
  assert.deepEqual(hit.json.data.orders.map((order) => order.orderRef), [`SV-LIST-${suffix}-MID`]);

  const miss = await request("/user/orders?search=no-such-ref", { token: ownerToken });
  assert.equal(miss.status, 200, JSON.stringify(miss.json));
  assert.deepEqual(miss.json.data.orders, []);
  assert.equal(miss.json.data.pagination.total, 0);
});

test("order list paginates with stable totals", async () => {
  const first = await request("/user/orders?page=1&limit=2", { token: ownerToken });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.data.orders.length, 2);
  assert.equal(first.json.data.pagination.total, 3);
  assert.equal(first.json.data.pagination.totalPages, 2);
  assert.deepEqual(
    first.json.data.orders.map((order) => order.orderRef),
    [`SV-LIST-${suffix}-NEW`, `SV-LIST-${suffix}-MID`],
  );

  const second = await request("/user/orders?page=2&limit=2", { token: ownerToken });
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.deepEqual(second.json.data.orders.map((order) => order.orderRef), [`SV-LIST-${suffix}-OLD`]);
});

test("order search cannot read another user's orders", async () => {
  const { status, json } = await request(`/user/orders?search=${suffix}-other`, { token: ownerToken });
  assert.equal(status, 200, JSON.stringify(json));
  assert.deepEqual(json.data.orders, []);
});

test("order list requires a signed-in user", async () => {
  const { status } = await request("/user/orders");
  assert.equal(status, 401);
});

test("order detail returns the status timeline and payment method", async () => {
  const { status, json } = await request(`/user/orders/SV-LIST-${suffix}-MID`, { token: ownerToken });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.data.status, "shipped");
  assert.equal(json.data.paymentMethod, "cod");
  assert.deepEqual(
    json.data.statusHistory.map((entry) => entry.status),
    ["placed", "shipped"],
  );
  assert.equal(json.data.items[0].image, `https://example.com/order-list/${suffix}-1.jpg`);
});

test("order detail is owner-only", async () => {
  const { status } = await request(`/user/orders/SV-LIST-${suffix}-MID`, { token: otherToken });
  assert.equal(status, 404);
});

test("cancelling one item restores only that item's stock", async () => {
  const { stockProduct, variant, order } = await makeCancelScenario();
  const { status, json } = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Ordered the wrong model" },
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.data.items[0].status, "cancelled");
  assert.equal(json.data.items[0].cancelReason, "Ordered the wrong model");
  assert.equal(json.data.items[1].status, "active");
  assert.equal(json.data.status, "placed");
  assert.equal(json.data.amountDue, 900);
  assert.equal(await stockOf(Product, stockProduct._id), 12);
  assert.equal(await stockOf(Variant, variant._id), 5);
});

test("cancelling the same item twice does not restore stock twice", async () => {
  const { stockProduct, variant, order } = await makeCancelScenario();
  const path = `/user/orders/${order.orderRef}/cancel`;
  const first = await request(path, { method: "POST", token: ownerToken, body: { itemIndexes: [1] } });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  const second = await request(path, { method: "POST", token: ownerToken, body: { itemIndexes: [1] } });
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.data.items[1].status, "cancelled");
  assert.equal(await stockOf(Product, stockProduct._id), 11);
  assert.equal(await stockOf(Variant, variant._id), 6);
});

test("cancelling every item marks the order cancelled with a history entry", async () => {
  const { stockProduct, variant, order } = await makeCancelScenario();
  const { status, json } = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: ownerToken,
    body: {},
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.data.status, "cancelled");
  assert.equal(json.data.items.every((item) => item.status === "cancelled"), true);
  assert.equal(json.data.statusHistory.at(-1).status, "cancelled");
  assert.equal(json.data.amountDue, 0);
  assert.equal(await stockOf(Product, stockProduct._id), 13);
  assert.equal(await stockOf(Variant, variant._id), 6);
});

test("a shipped order cannot be cancelled", async () => {
  const { stockProduct, order } = await makeCancelScenario("shipped");
  const { status } = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0] },
  });
  assert.equal(status, 409);
  assert.equal(await stockOf(Product, stockProduct._id), 10);
  const stored = await Order.findById(order._id);
  assert.equal(stored.items[0].status, "active");
});

test("another user cannot cancel an order", async () => {
  const { stockProduct, order } = await makeCancelScenario();
  const { status } = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: otherToken,
    body: { itemIndexes: [0] },
  });
  assert.equal(status, 404);
  assert.equal(await stockOf(Product, stockProduct._id), 10);
});

test("a return needs a reason of at least 10 characters", async () => {
  const { stockProduct, order } = await makeCancelScenario("delivered");
  const path = `/user/orders/${order.orderRef}/return`;
  const missing = await request(path, { method: "POST", token: ownerToken, body: { itemIndexes: [0] } });
  assert.equal(missing.status, 400);
  const short = await request(path, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "too short" },
  });
  assert.equal(short.status, 400);
  assert.equal(await stockOf(Product, stockProduct._id), 10);
  const stored = await Order.findById(order._id);
  assert.equal(stored.items[0].status, "active");
});

test("a non-delivered item cannot be returned", async () => {
  const { order } = await makeCancelScenario("shipped");
  const { status } = await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Arrived scratched on the frame" },
  });
  assert.equal(status, 409);
});

test("a return requested after the return window is rejected", async () => {
  const { order } = await makeCancelScenario("delivered");
  const DAY_MS = 24 * 60 * 60 * 1000;
  const path = `/user/orders/${order.orderRef}/return`;

  await Order.updateOne(
    { _id: order._id },
    { $set: { deliveredAt: new Date(Date.now() - 8 * DAY_MS) } },
  );
  const late = await request(path, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Screen has a dead pixel" },
  });
  assert.equal(late.status, 409);
  assert.match(late.json.message, /return window/i);
  assert.equal((await Order.findById(order._id)).items[0].status, "active");

  // Inside the window the same request still goes through.
  await Order.updateOne(
    { _id: order._id },
    { $set: { deliveredAt: new Date(Date.now() - 6 * DAY_MS) } },
  );
  const inWindow = await request(path, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Screen has a dead pixel" },
  });
  assert.equal(inWindow.status, 200, JSON.stringify(inWindow.json));
  assert.equal(inWindow.json.data.items[0].status, "return_requested");
});

test("a return request marks the item return_requested", async () => {
  const { stockProduct, order } = await makeCancelScenario("delivered");
  const { status, json } = await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Screen has a dead pixel" },
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.data.items[0].status, "return_requested");
  assert.equal(json.data.items[0].returnStatus, "requested");
  assert.equal(json.data.items[0].returnReason, "Screen has a dead pixel");
  assert.equal(json.data.status, "delivered");
  assert.equal(await stockOf(Product, stockProduct._id), 10);
});

test("only an admin can review a return", async () => {
  const { order } = await makeCancelScenario("delivered");
  const { status } = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], decision: "approve" },
  });
  assert.equal(status, 403);
});

test("approving a return restocks once and closes the order", async () => {
  const { stockProduct, variant, order } = await makeCancelScenario("delivered");
  const path = `/user/orders/${order.orderRef}/return`;
  for (const index of [0, 1]) {
    const res = await request(path, {
      method: "POST",
      token: ownerToken,
      body: { itemIndexes: [index], reason: "Item did not fit my needs" },
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
  }

  const approved = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0, 1], decision: "approve" },
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
  assert.equal(approved.json.data.items.every((item) => item.status === "returned"), true);
  assert.equal(approved.json.data.status, "returned");
  assert.equal(approved.json.data.statusHistory.at(-1).status, "returned");
  assert.equal(await stockOf(Product, stockProduct._id), 13);
  assert.equal(await stockOf(Variant, variant._id), 6);

  const again = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0, 1], decision: "approve" },
  });
  assert.equal(again.status, 409);
  assert.equal(await stockOf(Product, stockProduct._id), 13);
  assert.equal(await stockOf(Variant, variant._id), 6);
});

test("rejecting a return keeps the item active with the reason", async () => {
  const { stockProduct, order } = await makeCancelScenario("delivered");
  await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Changed my mind about the colour" },
  });
  const { status, json } = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "reject" },
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.data.items[0].status, "active");
  assert.equal(json.data.items[0].returnStatus, "rejected");
  assert.equal(json.data.items[0].returnReason, "Changed my mind about the colour");
  assert.equal(await stockOf(Product, stockProduct._id), 10);
});

test("a rejected return does not block undoing delivered to out for delivery", async () => {
  const { order } = await makeCancelScenario("delivered");
  const requested = await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Changed my mind about the colour" },
  });
  assert.equal(requested.status, 200, JSON.stringify(requested.json));

  const rejected = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "reject" },
  });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.json));

  const undo = await request(`/admin/orders/${order.orderRef}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "out_for_delivery" },
  });
  assert.equal(undo.status, 200, JSON.stringify(undo.json));
  assert.equal(undo.json.data.status, "out_for_delivery");
  assert.equal(undo.json.data.items[0].status, "active");
});

test("an open or approved return blocks undoing delivered to out for delivery", async () => {
  for (const decision of [null, "approve"]) {
    const { order } = await makeCancelScenario("delivered");
    const requested = await request(`/user/orders/${order.orderRef}/return`, {
      method: "POST",
      token: ownerToken,
      body: { itemIndexes: [0], reason: "Changed my mind about the colour" },
    });
    assert.equal(requested.status, 200, JSON.stringify(requested.json));
    if (decision) {
      const approved = await request(`/admin/orders/${order.orderRef}/return`, {
        method: "POST",
        token: adminToken,
        body: { itemIndexes: [0], decision },
      });
      assert.equal(approved.status, 200, JSON.stringify(approved.json));
    }
    const undo = await request(`/admin/orders/${order.orderRef}/status`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "out_for_delivery" },
    });
    assert.equal(undo.status, 400, JSON.stringify(undo.json));
    const stored = await Order.findById(order._id).lean();
    assert.equal(stored.status, "delivered");
  }
});

test("an admin can undo one status step and both moves stay in the timeline", async () => {
  const { order } = await makeCancelScenario("shipped");
  order.statusHistory = [
    { status: "placed", at: new Date(Date.now() - 60_000) },
    { status: "shipped", at: new Date() },
  ];
  await order.save();

  const back = await request(`/admin/orders/${order.orderRef}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "placed" },
  });
  assert.equal(back.status, 200, JSON.stringify(back.json));
  assert.equal(back.json.data.status, "placed");
  assert.deepEqual(
    back.json.data.statusHistory.map((entry) => entry.status),
    ["placed", "shipped", "placed"],
  );

  const forward = await request(`/admin/orders/${order.orderRef}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "shipped" },
  });
  assert.equal(forward.status, 200, JSON.stringify(forward.json));
  assert.equal(forward.json.data.status, "shipped");
});

test("admin cancel needs a reason and cannot be undone", async () => {
  const { order } = await makeCancelScenario("placed");
  const path = `/admin/orders/${order.orderRef}/status`;

  const missing = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "cancelled" },
  });
  assert.equal(missing.status, 400);
  assert.equal((await Order.findById(order._id)).status, "placed");

  const cancelled = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "cancelled", reason: "Customer asked by phone" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.data.status, "cancelled");
  assert.equal(cancelled.json.data.cancelReason, "Customer asked by phone");

  const reopen = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "shipped" },
  });
  assert.equal(reopen.status, 400);
  assert.equal((await Order.findById(order._id)).status, "cancelled");
});

test("admin cannot cancel once the order has shipped", async () => {
  const { order } = await makeCancelScenario("shipped");
  const path = `/admin/orders/${order.orderRef}/status`;
  const cancelled = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "cancelled", reason: "Too late to stop it" },
  });
  assert.equal(cancelled.status, 400, JSON.stringify(cancelled.json));
  assert.match(cancelled.json.message, /Cannot move this order from Shipped to Cancelled/);
  assert.equal((await Order.findById(order._id)).status, "shipped");
});

test("invoice downloads as a pdf for the owner only", async () => {
  const { order } = await makeCancelScenario("delivered");
  const res = await fetch(`${baseUrl}/user/orders/${order.orderRef}/invoice`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const pdf = Buffer.from(await res.arrayBuffer());
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/pdf/);
  assert.match(
    res.headers.get("content-disposition"),
    new RegExp(`samverse-invoice-${order.orderRef}\\.pdf`),
  );
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.length > 1000);

  const stranger = await fetch(`${baseUrl}/user/orders/${order.orderRef}/invoice`, {
    headers: { Authorization: `Bearer ${otherToken}` },
  });
  assert.equal(stranger.status, 404);
});

test("admin order list searches by customer email, filters, sorts and paginates", async () => {
  const shopper = await User.create({
    name: "List Shopper",
    email: `adminlist-${suffix}@samverse.test`,
    phone: null,
    passwordHash: "not-a-real-hash",
    emailVerified: true,
  });
  const make = async (tag, status, total) => {
    const order = await Order.create({
      orderRef: `SV-ADMINLIST-${suffix}-${tag}`,
      user: shopper._id,
      status,
      statusHistory: [{ status: "placed", at: new Date() }],
      items: [
        { product: product._id, name: "Admin List Item", price: total, quantity: 1, lineTotal: total },
      ],
      address: { name: "List Shopper", city: "Kochi", state: "Kerala", pin: "682001" },
      subtotal: total,
      totalDiscount: 0,
      total,
    });
    orderIds.push(order._id);
    return order;
  };
  await make("LOW", "placed", 500);
  await make("MID", "shipped", 1500);
  await make("HIGH", "delivered", 9000);

  const byEmail = await request(`/admin/orders?search=${encodeURIComponent(shopper.email)}`, {
    token: adminToken,
  });
  assert.equal(byEmail.status, 200, JSON.stringify(byEmail.json));
  assert.equal(byEmail.json.pagination.total, 3);
  assert.equal(byEmail.json.orders.length, 3);
  assert.equal(byEmail.json.orders.every((o) => o.user.email === shopper.email), true);
  assert.equal(byEmail.json.orders[0].user.name, "List Shopper");

  const delivered = await request(
    `/admin/orders?search=${encodeURIComponent(shopper.email)}&status=delivered`,
    { token: adminToken },
  );
  assert.equal(delivered.json.pagination.total, 1);
  assert.equal(delivered.json.orders[0].orderRef, `SV-ADMINLIST-${suffix}-HIGH`);

  const byTotal = await request(
    `/admin/orders?search=${encodeURIComponent(shopper.email)}&sort=total_desc`,
    { token: adminToken },
  );
  assert.deepEqual(
    byTotal.json.orders.map((o) => o.total),
    [9000, 1500, 500],
  );

  const pageTwo = await request(
    `/admin/orders?search=${encodeURIComponent(shopper.email)}&limit=1&page=2`,
    { token: adminToken },
  );
  assert.equal(pageTwo.json.pagination.total, 3);
  assert.equal(pageTwo.json.pagination.totalPages, 3);
  assert.equal(pageTwo.json.orders.length, 1);
  assert.equal(pageTwo.json.orders[0].user.email, shopper.email);
});

test("admin order list is admin only", async () => {
  const { status } = await request("/admin/orders", { token: ownerToken });
  assert.equal(status, 403);
});

test("admin order detail returns the customer, history and totals", async () => {
  const { order } = await makeCancelScenario("placed");
  const { status, json } = await request(`/admin/orders/${order.orderRef}`, {
    token: adminToken,
  });
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.data.orderRef, order.orderRef);
  assert.equal(json.data.user.email, owner.email);
  assert.equal(json.data.user.name, owner.name);
  assert.equal(json.data.items.length, 2);
  assert.deepEqual(
    json.data.statusHistory.map((entry) => entry.status),
    ["placed"],
  );
  assert.equal(typeof json.data.total, "number");

  const missing = await request("/admin/orders/SV-NOT-A-REAL-ORDER", { token: adminToken });
  assert.equal(missing.status, 404);
});

test("admin status moves follow the ladder and grow the history", async () => {
  const { order } = await makeCancelScenario("placed");
  const path = `/admin/orders/${order.orderRef}/status`;

  for (const next of ["shipped", "out_for_delivery", "delivered"]) {
    const { status, json } = await request(path, {
      method: "PATCH",
      token: adminToken,
      body: { status: next },
    });
    assert.equal(status, 200, JSON.stringify(json));
    assert.equal(json.data.status, next);
    assert.equal(json.data.statusHistory.at(-1).status, next);
    assert.equal(Boolean((await Order.findById(order._id)).deliveredAt), next === "delivered");
  }

  const stored = await Order.findById(order._id);
  assert.ok(stored.deliveredAt);
  assert.deepEqual(
    stored.statusHistory.map((entry) => entry.status),
    ["placed", "shipped", "out_for_delivery", "delivered"],
  );
});

test("an invalid status jump is rejected with a readable message", async () => {
  const { order } = await makeCancelScenario("placed");
  const { status, json } = await request(`/admin/orders/${order.orderRef}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "delivered" },
  });
  assert.equal(status, 400);
  assert.match(json.message, /Placed/);
  assert.equal((await Order.findById(order._id)).status, "placed");
});

test("admin cancel restores stock once before shipping", async () => {
  const { stockProduct, variant, order } = await makeCancelScenario("placed");
  const path = `/admin/orders/${order.orderRef}/status`;
  const first = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "cancelled", reason: "Customer changed their mind" },
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.data.status, "cancelled");
  assert.equal(first.json.data.cancelReason, "Customer changed their mind");
  assert.equal(first.json.data.items.every((item) => item.status === "cancelled"), true);
  assert.equal(first.json.data.statusHistory.at(-1).status, "cancelled");
  assert.equal(await stockOf(Product, stockProduct._id), 13);
  assert.equal(await stockOf(Variant, variant._id), 6);

  const again = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "cancelled" },
  });
  assert.equal(again.status, 400);
  assert.equal(await stockOf(Product, stockProduct._id), 13);
  assert.equal(await stockOf(Variant, variant._id), 6);
});

test("admin status tools are admin only", async () => {
  const { order } = await makeCancelScenario("placed");
  const detail = await request(`/admin/orders/${order.orderRef}`, { token: ownerToken });
  assert.equal(detail.status, 403);
  const move = await request(`/admin/orders/${order.orderRef}/status`, {
    method: "PATCH",
    token: ownerToken,
    body: { status: "shipped" },
  });
  assert.equal(move.status, 403);
});

test("the returns queue shows only orders with a requested return", async () => {
  const { order } = await makeCancelScenario("delivered");
  await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "The box arrived crushed" },
  });
  const { status, json } = await request(
    `/admin/orders?search=${order.orderRef}&return=requested`,
    { token: adminToken },
  );
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(json.pagination.total, 1);
  assert.equal(json.orders[0].orderRef, order.orderRef);

  const all = await request(`/admin/orders?search=${order.orderRef}&return=all`, {
    token: adminToken,
  });
  assert.equal(all.status, 200, JSON.stringify(all.json));
  assert.equal(all.json.pagination.total, 1);
  assert.equal(all.json.orders[0].orderRef, order.orderRef);
});

test("the returns queue includes mixed orders and every return state", async () => {
  const { order } = await makeCancelScenario("delivered");
  await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Faulty charging port on arrival" },
  });
  const requested = await request(`/admin/orders?search=${order.orderRef}&return=all`, {
    token: adminToken,
  });
  const requestedOnly = await request(`/admin/orders?search=${order.orderRef}&return=requested`, {
    token: adminToken,
  });
  assert.equal(requested.json.pagination.total, 1);
  assert.equal(requestedOnly.json.pagination.total, 1);

  const approved = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "approve" },
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
  const approvedAll = await request(`/admin/orders?search=${order.orderRef}&return=all`, {
    token: adminToken,
  });
  assert.equal(approvedAll.json.pagination.total, 1);
  const approvedRequested = await request(`/admin/orders?search=${order.orderRef}&return=requested`, {
    token: adminToken,
  });
  assert.equal(approvedRequested.json.pagination.total, 0);

  const { order: rejectedOrder } = await makeCancelScenario("delivered");
  await request(`/user/orders/${rejectedOrder.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Changed my mind about the colour" },
  });
  const rejected = await request(`/admin/orders/${rejectedOrder.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "reject" },
  });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.json));
  const rejectedAll = await request(`/admin/orders?search=${rejectedOrder.orderRef}&return=all`, {
    token: adminToken,
  });
  assert.equal(rejectedAll.json.pagination.total, 1);

  const { order: plain } = await makeCancelScenario("delivered");
  const plainAll = await request(`/admin/orders?search=${plain.orderRef}&return=all`, {
    token: adminToken,
  });
  assert.equal(plainAll.json.pagination.total, 0);
});

test("a partly cancelled invoice reconciles from subtotal through coupon to total", async () => {
  const order = await Order.create({
    orderRef: `SV-PARTIAL-INVOICE-${suffix}`,
    user: owner._id,
    status: "placed",
    statusHistory: [{ status: "placed", at: new Date() }],
    items: [
      {
        product: product._id,
        name: "Cancelled Phone",
        price: 1000,
        quantity: 1,
        lineTotal: 1000,
        status: "cancelled",
        cancelReason: "Changed mind before dispatch",
        stockRestored: true,
      },
      { product: product._id, name: "Active Phone", price: 1000, quantity: 1, lineTotal: 1000 },
    ],
    address: { name: "Invoice Test", city: "Kochi", state: "Kerala", pin: "682001" },
    discounts: [{ code: "SAVE500", discount: 500 }],
    subtotal: 2000,
    totalDiscount: 500,
    total: 1500,
  });
  orderIds.push(order._id);

  const res = await fetch(`${baseUrl}/user/orders/${order.orderRef}/invoice`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(res.status, 200);
  const tokens = extractPdfTokens(Buffer.from(await res.arrayBuffer()));
  assert.ok(
    findSequence(tokens, [
      "Subtotal",
      "Rs. 2,000",
      "Cancelled items",
      "-Rs. 1,000",
      "Coupon SAVE500",
      "-Rs. 250",
      "Delivery",
      "Free",
      "Total",
      "Rs. 750",
    ]) >= 0,
    JSON.stringify(tokens),
  );
});

test("a partly cancelled invoice prorates the coupon so the rows reconcile to the total", async () => {
  const order = await Order.create({
    orderRef: `SV-UNUSED-INVOICE-${suffix}`,
    user: owner._id,
    status: "placed",
    statusHistory: [{ status: "placed", at: new Date() }],
    items: [
      {
        product: product._id,
        name: "Cancelled Phone",
        price: 1500,
        quantity: 1,
        lineTotal: 1500,
        status: "cancelled",
        cancelReason: "Changed mind before dispatch",
        stockRestored: true,
      },
      { product: product._id, name: "Active Phone", price: 500, quantity: 1, lineTotal: 500 },
    ],
    address: { name: "Invoice Test", city: "Kochi", state: "Kerala", pin: "682001" },
    discounts: [{ code: "BIG", discount: 1200 }],
    subtotal: 2000,
    totalDiscount: 1200,
    total: 800,
  });
  orderIds.push(order._id);

  const res = await fetch(`${baseUrl}/user/orders/${order.orderRef}/invoice`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(res.status, 200);
  const tokens = extractPdfTokens(Buffer.from(await res.arrayBuffer()));
  assert.ok(
    findSequence(tokens, [
      "Subtotal",
      "Rs. 2,000",
      "Cancelled items",
      "-Rs. 1,500",
      "Coupon BIG",
      "-Rs. 300",
      "Delivery",
      "Free",
      "Total",
      "Rs. 200",
    ]) >= 0,
    JSON.stringify(tokens),
  );
});

test("a partial COD cancellation prorates the coupon for the remaining amount due and invoice", async () => {
  const order = await Order.create({
    orderRef: `SV-COD-PARTIAL-${suffix}`,
    user: owner._id,
    status: "placed",
    statusHistory: [{ status: "placed", at: new Date() }],
    items: [
      { product: product._id, name: "Expensive Phone", price: 2500, quantity: 1, lineTotal: 2500 },
      { product: product._id, name: "Cheap Phone", price: 500, quantity: 1, lineTotal: 500 },
    ],
    address: { name: "Invoice Test", city: "Kochi", state: "Kerala", pin: "682001" },
    discounts: [{ code: "FLAT1200", discount: 1200 }],
    subtotal: 3000,
    totalDiscount: 1200,
    total: 1800,
    paymentMethod: "cod",
  });
  orderIds.push(order._id);

  const cancelled = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Changed mind before dispatch" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  // Cancelled share is 1800 * 2500 / 3000 = 1500, so 300 remains due on the 500 line.
  assert.equal(cancelled.json.data.amountDue, 300);

  const res = await fetch(`${baseUrl}/user/orders/${order.orderRef}/invoice`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(res.status, 200);
  const tokens = extractPdfTokens(Buffer.from(await res.arrayBuffer()));
  assert.ok(
    findSequence(tokens, [
      "Subtotal",
      "Rs. 3,000",
      "Cancelled items",
      "-Rs. 2,500",
      "Coupon FLAT1200",
      "-Rs. 200",
      "Delivery",
      "Free",
      "Total",
      "Rs. 300",
    ]) >= 0,
    JSON.stringify(tokens),
  );

  const rest = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [1], reason: "Cancel the remaining line too" },
  });
  assert.equal(rest.status, 200, JSON.stringify(rest.json));
  assert.equal(rest.json.data.status, "cancelled");
  assert.equal(rest.json.data.amountDue, 0);
});

test("a partial cancellation rounds the remaining amount due like the refund share", async () => {
  const order = await Order.create({
    orderRef: `SV-ROUND-PARTIAL-${suffix}`,
    user: owner._id,
    status: "placed",
    statusHistory: [{ status: "placed", at: new Date() }],
    items: [
      { product: product._id, name: "Phone A", price: 1000, quantity: 1, lineTotal: 1000 },
      { product: product._id, name: "Phone B", price: 2000, quantity: 1, lineTotal: 2000 },
    ],
    address: { name: "Invoice Test", city: "Kochi", state: "Kerala", pin: "682001" },
    discounts: [{ code: "SAVE100", discount: 100 }],
    subtotal: 3000,
    totalDiscount: 100,
    total: 2900,
    paymentMethod: "cod",
  });
  orderIds.push(order._id);

  const cancelled = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Changed mind before dispatch" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  // 2900 * 1000 / 3000 rounds to 967, leaving 1933 rather than 1900.
  assert.equal(cancelled.json.data.amountDue, 1933);
});

test("approving the last return closes the order when another line was cancelled", async () => {
  const { stockProduct, variant, order } = await makeCancelScenario("placed");
  const cancelled = await request(`/user/orders/${order.orderRef}/cancel`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Ordered the wrong model" },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));

  for (const status of ["shipped", "out_for_delivery", "delivered"]) {
    const moved = await request(`/admin/orders/${order.orderRef}/status`, {
      method: "PATCH",
      token: adminToken,
      body: { status },
    });
    assert.equal(moved.status, 200, JSON.stringify(moved.json));
  }

  const requested = await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [1], reason: "Screen flickers after two days" },
  });
  assert.equal(requested.status, 200, JSON.stringify(requested.json));

  const approved = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [1], decision: "approve" },
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
  assert.equal(approved.json.data.status, "returned");
  assert.equal(approved.json.data.statusHistory.at(-1).status, "returned");
  assert.equal(approved.json.data.items[0].status, "cancelled");
  assert.equal(approved.json.data.items[1].status, "returned");
  assert.equal(await stockOf(Product, stockProduct._id), 13);
  assert.equal(await stockOf(Variant, variant._id), 6);
});

test("an approved partial return blocks status moves, cancellation and double restock", async () => {
  const { stockProduct, variant, order } = await makeCancelScenario("delivered");
  const path = `/admin/orders/${order.orderRef}/status`;

  await request(`/user/orders/${order.orderRef}/return`, {
    method: "POST",
    token: ownerToken,
    body: { itemIndexes: [0], reason: "Screen flickers after two days" },
  });
  let response = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "shipped" },
  });
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.match(response.json.message, /Cannot move this order from Delivered to Shipped/);
  assert.equal((await Order.findById(order._id)).status, "delivered");

  const approved = await request(`/admin/orders/${order.orderRef}/return`, {
    method: "POST",
    token: adminToken,
    body: { itemIndexes: [0], decision: "approve" },
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
  assert.equal(approved.json.data.items[0].status, "returned");
  assert.equal(approved.json.data.items[0].returnStatus, "approved");
  assert.equal(approved.json.data.items[1].status, "active");
  assert.equal(await stockOf(Product, stockProduct._id), 12);

  for (const body of [
    { status: "shipped" },
    { status: "out_for_delivery" },
    { status: "cancelled", reason: "Customer asked by phone" },
  ]) {
    response = await request(path, { method: "PATCH", token: adminToken, body });
    assert.equal(response.status, 400, JSON.stringify(response.json));
    assert.match(response.json.message, /Cannot move this order from Delivered to/);
  }

  const stored = await Order.findById(order._id);
  assert.equal(stored.status, "delivered");
  assert.equal(stored.items[0].status, "returned");
  assert.equal(stored.items[0].returnStatus, "approved");
  assert.equal(stored.items[1].status, "active");
  assert.equal(await stockOf(Product, stockProduct._id), 12);
  assert.equal(await stockOf(Variant, variant._id), 5);
});

test("a Razorpay invoice shows the online payment reference", async () => {
  const order = await Order.create({
    orderRef: `SV-RZP-INVOICE-${suffix}`,
    user: owner._id,
    status: "placed",
    statusHistory: [{ status: "placed", at: new Date() }],
    items: [{ product: product._id, name: "Paid Phone", price: 1500, quantity: 1, lineTotal: 1500 }],
    address: { name: "Invoice Test", city: "Kochi", state: "Kerala", pin: "682001" },
    subtotal: 1500,
    totalDiscount: 0,
    total: 1500,
    paymentMethod: "razorpay",
    paymentStatus: "paid",
    razorpayPaymentId: "pay_test_invoice",
    paidAt: new Date(),
  });
  orderIds.push(order._id);

  const res = await fetch(`${baseUrl}/user/orders/${order.orderRef}/invoice`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(res.status, 200);
  const tokens = extractPdfTokens(Buffer.from(await res.arrayBuffer()));
  assert.ok(
    findSequence(tokens, ["PAYMENT", "Paid online via Razorpay (pay_test_invoice) Rs. 1,500"]) >= 0,
    JSON.stringify(tokens),
  );
});
