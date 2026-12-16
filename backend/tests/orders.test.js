const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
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

test("an admin can undo one status step and both moves stay in the timeline", async () => {
  const { order } = await makeCancelScenario("packed");
  order.statusHistory = [
    { status: "placed", at: new Date(Date.now() - 60_000) },
    { status: "packed", at: new Date() },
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
    ["placed", "packed", "placed"],
  );

  const forward = await request(`/admin/orders/${order.orderRef}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "packed" },
  });
  assert.equal(forward.status, 200, JSON.stringify(forward.json));
  assert.equal(forward.json.data.status, "packed");
});

test("admin cancel needs a reason and cannot be undone", async () => {
  const { order } = await makeCancelScenario("packed");
  const path = `/admin/orders/${order.orderRef}/status`;

  const missing = await request(path, {
    method: "PATCH",
    token: adminToken,
    body: { status: "cancelled" },
  });
  assert.equal(missing.status, 400);
  assert.equal((await Order.findById(order._id)).status, "packed");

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
    body: { status: "packed" },
  });
  assert.equal(reopen.status, 400);
  assert.equal((await Order.findById(order._id)).status, "cancelled");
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
  const { order } = await makeCancelScenario("packed");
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

  for (const next of ["packed", "shipped", "delivered"]) {
    const { status, json } = await request(path, {
      method: "PATCH",
      token: adminToken,
      body: { status: next },
    });
    assert.equal(status, 200, JSON.stringify(json));
    assert.equal(json.data.status, next);
    assert.equal(json.data.statusHistory.at(-1).status, next);
  }

  const stored = await Order.findById(order._id);
  assert.ok(stored.deliveredAt);
  assert.deepEqual(
    stored.statusHistory.map((entry) => entry.status),
    ["placed", "packed", "shipped", "delivered"],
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
  const { stockProduct, variant, order } = await makeCancelScenario("packed");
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
    body: { status: "packed" },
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
});
