const assert = require("node:assert/strict");
const path = require("node:path");
const zlib = require("node:zlib");
const { after, before, test } = require("node:test");
require("dotenv").config({ path: path.join(__dirname, "test.env") });
const mongoose = require("mongoose");

const app = require("../src/app");
const Category = require("../src/models/categoryModel");
const Coupon = require("../src/models/couponModel");
const CouponUse = require("../src/models/couponUseModel");
const Order = require("../src/models/orderModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 8)}`;
const fixtureIds = { users: [], categories: [], products: [], coupons: [] };
let server;
let baseUrl;
let adminToken;
let userToken;
let userId;
let categoryA;
let categoryB;
let categoryC;
let productA;
let productB;
let productTop;
let partialCancel;
let returnedCod;
let fullCancel;
let refundProduct;
let missingProductId;
let sequence = 0;

const next = () => {
  sequence += 1;
  return sequence;
};

const request = async (pathname, { token, raw = false, method = "GET" } = {}) => {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (raw) {
    return {
      status: response.status,
      headers: response.headers,
      buffer: Buffer.from(await response.arrayBuffer()),
    };
  }
  const json = await response.json().catch(() => ({}));
  return { status: response.status, headers: response.headers, json };
};

const readZip = (buffer) => {
  let eocd = buffer.length - 22;
  while (eocd >= 0 && buffer.readUInt32LE(eocd) !== 0x06054b50) eocd -= 1;
  assert.ok(eocd >= 0, "EOCD not found");
  const count = buffer.readUInt16LE(eocd + 10);
  let ptr = buffer.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let i = 0; i < count; i += 1) {
    assert.equal(buffer.readUInt32LE(ptr), 0x02014b50);
    const method = buffer.readUInt16LE(ptr + 10);
    const crc = buffer.readUInt32LE(ptr + 16);
    const size = buffer.readUInt32LE(ptr + 20);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const offset = buffer.readUInt32LE(ptr + 42);
    const name = buffer.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    assert.equal(buffer.readUInt32LE(offset), 0x04034b50);
    const localNameLen = buffer.readUInt16LE(offset + 26);
    const localExtraLen = buffer.readUInt16LE(offset + 28);
    const start = offset + 30 + localNameLen + localExtraLen;
    const data = buffer.subarray(start, start + size);
    assert.equal(method, 0, `${name} stored`);
    assert.equal(zlib.crc32(data) >>> 0, crc, `crc ${name}`);
    files.set(name, data);
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return files;
};

const assertWellFormedXml = (xml, label) => {
  assert.ok(xml.startsWith("<?xml"), `${label}: declaration`);
  assert.equal(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml), false, `${label}: control chars`);
  assert.equal(/&(?!(amp|lt|gt|quot|apos);)/.test(xml), false, `${label}: unescaped &`);
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, "");
  const stack = [];
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g;
  let last = 0;
  let match;
  while ((match = tag.exec(body))) {
    const between = body.slice(last, match.index);
    assert.equal(between.includes("<") || between.includes(">"), false, `${label}: stray bracket`);
    last = tag.lastIndex;
    const [, closing, name, , selfClosing] = match;
    if (closing) {
      assert.equal(stack.pop(), name, `${label}: closing ${name}`);
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  const tail = body.slice(last);
  assert.equal(tail.includes("<") || tail.includes(">"), false, `${label}: stray tail`);
  assert.deepEqual(stack, [], `${label}: balanced tags`);
};

const sheetRows = (sheet) => {
  const rows = [];
  for (const rowMatch of sheet.matchAll(/<row r="\d+">([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const cellMatch of rowMatch[1].matchAll(
      /<c r="([A-Z]+)\d+"(?: t="inlineStr")?>(?:<is><t[^>]*>(.*?)<\/t><\/is>|<v>([^<]*)<\/v>)<\/c>/g,
    )) {
      const [, col, text, num] = cellMatch;
      let index = 0;
      for (const ch of col) index = index * 26 + (ch.charCodeAt(0) - 64);
      cells[index - 1] = text !== undefined ? text : Number(num);
    }
    rows.push(cells);
  }
  return rows;
};

const summaryValue = (rows, label) => {
  const row = rows.find((cells) => cells[0] === label);
  assert.ok(row, `summary row ${label} missing`);
  return row[1];
};

const tableRows = (sheet, firstHeader) => {
  const rows = sheetRows(sheet);
  const headerIndex = rows.findIndex((cells) => cells[0] === firstHeader);
  assert.ok(headerIndex >= 0, `table header ${firstHeader} missing`);
  const headers = rows[headerIndex];
  return rows
    .slice(headerIndex + 1)
    .map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index]])));
};

const seedOrder = async (overrides) => {
  const order = await Order.create({
    orderRef: `RPT-${suffix}-${next()}`,
    user: userId,
    address: { name: "Report Customer", address: "1 Test Street", city: "calicut", state: "kerala", pin: "673001", phone: "9876543210" },
    items: [],
    discounts: [],
    subtotal: 0,
    totalDiscount: 0,
    total: 0,
    status: "delivered",
    paymentMethod: "cod",
    paymentStatus: "pending",
    ...overrides,
  });
  return order;
};

const line = (product, overrides = {}) => ({
  product: product._id,
  name: product.name,
  category: product.category,
  brand: product.brand,
  mrp: product.mrp,
  originalPrice: product.price,
  price: product.price,
  quantity: 1,
  lineTotal: product.price,
  status: "active",
  ...overrides,
});

const monthsAgo = (ymd) => new Date(ymd);

const seedFixtures = async () => {
  categoryA = await Category.create({ name: `Report Phones ${suffix}`, slug: `report-phones-${suffix}` });
  categoryB = await Category.create({ name: `Report Audio ${suffix}`, slug: `report-audio-${suffix}` });
  categoryC = await Category.create({ name: `Report Returns ${suffix}`, slug: `report-returns-${suffix}` });
  fixtureIds.categories.push(categoryA._id, categoryB._id, categoryC._id);

  const images = (slug) =>
    [1, 2, 3].map((index) => ({
      url: `https://example.com/report/${slug}-${index}.jpg`,
      publicId: `report-${slug}-${index}`,
    }));
  productA = await Product.create({ name: `Report Product A ${suffix}`, slug: `report-product-a-${suffix}`, brand: "ReportBrand", category: categoryA._id, images: images("a"), mrp: 1000, price: 800, stock: 5000, status: "active" });
  productB = await Product.create({ name: `Fallback Live Product ${suffix}`, slug: `report-product-b-${suffix}`, brand: "LiveBrand", category: categoryB._id, images: images("b"), mrp: 500, price: 400, stock: 5000, status: "active" });
  productTop = await Product.create({ name: `Top Seller Product ${suffix}`, slug: `report-product-top-${suffix}`, brand: "ReportBrand", category: categoryA._id, images: images("top"), mrp: 1200, price: 1000, stock: 5000, status: "active" });
  partialCancel = await Product.create({ name: `Partial Cancel ${suffix}`, slug: `report-partial-cancel-${suffix}`, brand: "PartialCancelBrand", category: categoryC._id, images: images("partial-cancel"), mrp: 100, price: 100, stock: 5000, status: "active" });
  returnedCod = await Product.create({ name: `Returned COD ${suffix}`, slug: `report-returned-cod-${suffix}`, brand: "ReturnBrand", category: categoryC._id, images: images("returned-cod"), mrp: 50, price: 50, stock: 5000, status: "active" });
  fullCancel = await Product.create({ name: `Full Cancel ${suffix}`, slug: `report-full-cancel-${suffix}`, brand: "CancelBrand", category: categoryC._id, images: images("full-cancel"), mrp: 200, price: 200, stock: 5000, status: "active" });
  refundProduct = await Product.create({ name: `Refund Partial ${suffix}`, slug: `report-refund-partial-${suffix}`, brand: "RefundBrand", category: categoryC._id, images: images("refund-partial"), mrp: 500, price: 500, stock: 5000, status: "active" });
  fixtureIds.products.push(productA._id, productB._id, productTop._id, partialCancel._id, returnedCod._id, fullCancel._id, refundProduct._id);
  missingProductId = new mongoose.Types.ObjectId();

  // Isolated March 2025 window for exact report math.
  await seedOrder({
    createdAt: monthsAgo("2025-03-05T10:00:00+05:30"),
    status: "delivered",
    address: { name: "Asha Rao" },
    items: [line(productA, { originalPrice: 1000, price: 800, quantity: 2, lineTotal: 1600, category: categoryA._id, brand: "ReportBrand" })],
    subtotal: 1600,
    discounts: [{ code: "SAVE10", discount: 100 }],
    totalDiscount: 100,
    total: 1500,
    paymentMethod: "razorpay",
    paymentStatus: "paid",
  });
  await seedOrder({
    createdAt: monthsAgo("2025-03-10T10:00:00+05:30"),
    status: "returned",
    address: { name: "Bala" },
    items: [
      line(productB, { originalPrice: 500, price: 500, quantity: 1, lineTotal: 500, status: "returned", category: null, brand: null }),
      line(productA, { name: "Legacy priced line", originalPrice: null, price: 300, quantity: 3, lineTotal: 900, category: null, brand: null }),
    ],
    subtotal: 1400,
    discounts: [{ code: "save10", discount: 50 }, { code: "WELCOME", discount: 25 }],
    totalDiscount: 75,
    total: 1325,
    paymentMethod: "wallet",
    paymentStatus: "paid",
    refundedAmount: 500,
  });
  await seedOrder({
    createdAt: monthsAgo("2025-03-15T10:00:00+05:30"),
    status: "cancelled",
    address: { name: "Chetan" },
    items: [line(productA, { originalPrice: 1000, price: 1000, quantity: 1, lineTotal: 1000, status: "cancelled", category: categoryA._id, brand: "ReportBrand" })],
    subtotal: 1000,
    totalDiscount: 0,
    total: 1000,
    paymentMethod: "razorpay",
    paymentStatus: "refunded",
    refundedAmount: 1000,
  });
  await seedOrder({
    createdAt: monthsAgo("2025-03-20T10:00:00+05:30"),
    status: "placed",
    address: { name: 'A & <B> "C"' },
    items: [
      {
        product: missingProductId,
        name: "Legacy Gadget",
        category: null,
        brand: null,
        mrp: 600,
        originalPrice: 600,
        price: 400,
        quantity: 2,
        lineTotal: 800,
        status: "active",
      },
    ],
    subtotal: 800,
    totalDiscount: 0,
    total: 800,
    paymentMethod: "cod",
    paymentStatus: "pending",
  });

  // Outside the March window. The second order is April 30 in UTC but
  // May 1 in IST, so month bucketing must use the report timezone.
  await seedOrder({
    createdAt: monthsAgo("2025-04-30T23:45:00+05:30"),
    address: { name: "April Buyer" },
    items: [line(productB, { quantity: 1, lineTotal: 400 })],
    subtotal: 400,
    total: 400,
  });
  await seedOrder({
    createdAt: monthsAgo("2025-05-01T00:15:00+05:30"),
    address: { name: "May Buyer" },
    items: [line(productB, { quantity: 1, lineTotal: 400 })],
    subtotal: 400,
    total: 400,
  });

  // All-time top sellers (2024): big winner, deleted product snapshot, old order fallback.
  await seedOrder({
    createdAt: monthsAgo("2024-06-15T12:00:00+05:30"),
    items: [line(productTop, { quantity: 900, lineTotal: 900000, category: categoryA._id, brand: "ReportBrand" })],
    subtotal: 900000,
    total: 900000,
  });
  await seedOrder({
    createdAt: monthsAgo("2024-07-01T12:00:00+05:30"),
    items: [
      {
        product: new mongoose.Types.ObjectId(),
        name: "Ghost Speaker",
        category: null,
        brand: "GhostBrand",
        mrp: 500,
        originalPrice: 500,
        price: 500,
        quantity: 100,
        lineTotal: 50000,
        status: "active",
      },
    ],
    subtotal: 50000,
    total: 50000,
  });
  await seedOrder({
    createdAt: monthsAgo("2024-08-01T12:00:00+05:30"),
    address: { name: "Fallback Buyer" },
    items: [line(productB, { quantity: 80, lineTotal: 32000, category: null, brand: null })],
    subtotal: 32000,
    total: 32000,
  });

  // Isolated 2023 months for partial cancel/return, full cancel and partial refund.
  await seedOrder({
    createdAt: monthsAgo("2023-06-10T10:00:00+05:30"),
    status: "placed",
    address: { name: "Partial Buyer" },
    items: [
      line(partialCancel, { quantity: 300, lineTotal: 30000, status: "cancelled" }),
      line(productB, { price: 100, originalPrice: 100, quantity: 50, lineTotal: 5000 }),
    ],
    subtotal: 35000,
    discounts: [{ code: "PARTIAL10", discount: 3500 }],
    totalDiscount: 3500,
    total: 31500,
    paymentMethod: "razorpay",
    paymentStatus: "paid",
    refundedAmount: 27000,
  });
  await seedOrder({
    createdAt: monthsAgo("2023-07-10T10:00:00+05:30"),
    status: "delivered",
    address: { name: "Returned COD Buyer" },
    items: [
      line(returnedCod, { quantity: 400, lineTotal: 20000, status: "returned" }),
      line(productB, { price: 20, originalPrice: 20, quantity: 40, lineTotal: 800 }),
    ],
    subtotal: 20800,
    totalDiscount: 0,
    total: 20800,
    paymentMethod: "cod",
    paymentStatus: "pending",
  });
  await seedOrder({
    createdAt: monthsAgo("2023-08-10T10:00:00+05:30"),
    status: "cancelled",
    address: { name: "Full Cancel Buyer" },
    items: [line(fullCancel, { quantity: 500, lineTotal: 100000, status: "cancelled" })],
    subtotal: 100000,
    totalDiscount: 0,
    total: 100000,
    paymentMethod: "razorpay",
    paymentStatus: "refunded",
    refundedAmount: 100000,
  });
  await seedOrder({
    createdAt: monthsAgo("2023-09-10T10:00:00+05:30"),
    status: "delivered",
    address: { name: "Refund Buyer" },
    items: [line(refundProduct, { quantity: 2, lineTotal: 1000 })],
    subtotal: 1000,
    totalDiscount: 0,
    total: 1000,
    paymentMethod: "razorpay",
    paymentStatus: "paid",
    refundedAmount: 300,
  });

  // Isolated 2022 months for edge-case guards.
  // Cumulative refund: 600 settled share + 100 ad-hoc refund.
  await seedOrder({
    createdAt: monthsAgo("2022-02-10T10:00:00+05:30"),
    status: "placed",
    address: { name: "Small Refund Buyer" },
    items: [
      line(refundProduct, { originalPrice: 600, price: 600, quantity: 1, lineTotal: 600, status: "cancelled" }),
      line(refundProduct, { originalPrice: 400, price: 400, quantity: 1, lineTotal: 400 }),
    ],
    subtotal: 1000,
    totalDiscount: 0,
    total: 1000,
    paymentMethod: "razorpay",
    paymentStatus: "paid",
    refundedAmount: 700,
  });
  // Legacy cancelled order with stale active item status: order-level guard must settle it.
  await seedOrder({
    createdAt: monthsAgo("2022-03-10T10:00:00+05:30"),
    status: "cancelled",
    address: { name: "Legacy Cancel Buyer" },
    items: [line(productB, { originalPrice: 2500, price: 2500, quantity: 1, lineTotal: 2500 })],
    subtotal: 2500,
    totalDiscount: 0,
    total: 2500,
    paymentMethod: "razorpay",
    paymentStatus: "refunded",
    refundedAmount: 2500,
  });
  // Fully returned order: stays in order counts with zero sales.
  await seedOrder({
    createdAt: monthsAgo("2022-04-10T10:00:00+05:30"),
    status: "returned",
    address: { name: "Fully Returned Buyer" },
    items: [
      line(productB, { originalPrice: 1200, price: 1200, quantity: 1, lineTotal: 1200, status: "returned" }),
    ],
    subtotal: 1200,
    totalDiscount: 0,
    total: 1200,
    paymentMethod: "razorpay",
    paymentStatus: "refunded",
    refundedAmount: 1200,
  });
  // Legacy returned order with stale active item status: order-level guard must settle it.
  await seedOrder({
    createdAt: monthsAgo("2022-05-10T10:00:00+05:30"),
    status: "returned",
    address: { name: "Legacy Returned Buyer" },
    items: [line(productB, { originalPrice: 1500, price: 1500, quantity: 1, lineTotal: 1500 })],
    subtotal: 1500,
    totalDiscount: 0,
    total: 1500,
    paymentMethod: "razorpay",
    paymentStatus: "refunded",
    refundedAmount: 1500,
  });
  // Free (zero subtotal) order: prorating settledShare must not divide by zero.
  // Its own item keeps productB's quantities untouched for the top-10 checks.
  const freeLine = {
    product: new mongoose.Types.ObjectId(),
    name: "Free Product",
    category: null,
    brand: "FreeBrand",
    mrp: 0,
    originalPrice: 0,
    price: 0,
    quantity: 1,
    lineTotal: 0,
    status: "active",
  };
  await seedOrder({
    createdAt: monthsAgo("2021-01-10T10:00:00+05:30"),
    status: "delivered",
    address: { name: "Free Buyer" },
    items: [{ ...freeLine, status: "cancelled" }, freeLine],
    subtotal: 0,
    totalDiscount: 0,
    total: 0,
    paymentMethod: "cod",
    paymentStatus: "pending",
  });
};

const cleanupFixtures = async () => {
  if (mongoose.connection.readyState === 0) return;
  const coupons = await Coupon.find({ code: new RegExp(`^RPT${suffix}`, "i") }).select("_id");
  const couponIds = [...fixtureIds.coupons, ...coupons.map((coupon) => coupon._id)];
  await Promise.allSettled([
    Order.deleteMany({ user: { $in: fixtureIds.users } }),
    CouponUse.deleteMany({ coupon: { $in: couponIds } }),
    Coupon.deleteMany({ _id: { $in: couponIds } }),
    Product.deleteMany({ _id: { $in: fixtureIds.products } }),
    Category.deleteMany({ _id: { $in: fixtureIds.categories } }),
    User.deleteMany({ _id: { $in: fixtureIds.users } }),
  ]);
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([Order.init(), Product.init(), Category.init(), Coupon.init()]);

  const admin = await User.create({
    name: "Report Admin",
    email: `report-admin-${suffix}@samverse.test`,
    passwordHash: "report-test-hash",
    role: "admin",
    wishlist: [],
  });
  const shopper = await User.create({
    name: "Report Shopper",
    email: `report-shopper-${suffix}@samverse.test`,
    passwordHash: "report-test-hash",
    role: "user",
    wishlist: [],
  });
  fixtureIds.users.push(admin._id, shopper._id);
  adminToken = signToken(admin);
  userToken = signToken(shopper);
  userId = shopper._id;

  await seedFixtures();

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
  await cleanupFixtures();
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("sales report computes discounts, refunds, coupons and pagination for a custom range", async () => {
  const res = await request(
    "/admin/reports/sales?preset=custom&from=2025-03-01&to=2025-03-31&page=1&limit=2",
    { token: adminToken },
  );
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const data = res.json.data;
  assert.equal(data.range.preset, "custom");
  assert.equal(data.range.from, "2025-03-01");
  assert.equal(data.range.to, "2025-03-31");
  assert.deepEqual(data.summary, {
    salesCount: 3,
    baseValue: 3200,
    itemDiscount: 800,
    orderAmount: 2400,
    couponDiscount: 100,
    totalDiscount: 900,
    netSales: 2300,
    totalRefunded: 500,
    netRealized: 2300,
  });
  assert.deepEqual(data.coupons, [
    { code: "SAVE10", uses: 2, discount: 150 },
    { code: "WELCOME", uses: 1, discount: 25 },
  ]);
  assert.equal(data.pagination.total, 3);
  assert.equal(data.pagination.totalPages, 2);
  assert.equal(data.rows.length, 2);

  const page2 = await request(
    "/admin/reports/sales?preset=custom&from=2025-03-01&to=2025-03-31&page=2&limit=2",
    { token: adminToken },
  );
  assert.equal(page2.status, 200);
  assert.equal(page2.json.data.rows.length, 1);
  const third = page2.json.data.rows[0];
  assert.equal(third.orderAmount, 1600);
  assert.equal(third.itemDiscount, 400);
  assert.equal(third.baseValue, 2000);
  assert.equal(third.couponDiscount, 100);
  assert.equal(third.netSales, 1500);
  assert.equal(third.netRealized, 1500);
  assert.equal(third.customer, "Asha Rao");
  assert.ok(third.date);
});

test("old orders without brand/category snapshots and legacy prices still report safely", async () => {
  const res = await request(
    "/admin/reports/sales?preset=custom&from=2025-03-10&to=2025-03-20",
    { token: adminToken },
  );
  assert.equal(res.status, 200);
  const rows = res.json.data.rows;
  const returned = rows.find((row) => row.status === "returned");
  assert.equal(returned.orderAmount, 0);
  assert.equal(returned.itemDiscount, 0);
  assert.equal(returned.couponDiscount, 0);
  assert.equal(returned.refundedAmount, 500);
  assert.equal(returned.netSales, 0);
  assert.equal(returned.netRealized, 0);
  const legacy = rows.find((row) => row.customer === 'A & <B> "C"');
  assert.equal(legacy.itemDiscount, 400);
  assert.equal(legacy.baseValue, 1200);
});

test("presets resolve to local calendar ranges and custom dates are strictly validated", async () => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  const today = `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  const weekStartDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 6));
  const weekStart = `${weekStartDate.getUTCFullYear()}-${String(weekStartDate.getUTCMonth() + 1).padStart(2, "0")}-${String(weekStartDate.getUTCDate()).padStart(2, "0")}`;

  const daily = await request("/admin/reports/sales?preset=daily", { token: adminToken });
  assert.equal(daily.status, 200);
  assert.equal(daily.json.data.range.from, today);
  assert.equal(daily.json.data.range.to, today);

  const weekly = await request("/admin/reports/sales?preset=weekly", { token: adminToken });
  assert.equal(weekly.status, 200);
  assert.equal(weekly.json.data.range.from, weekStart);
  assert.equal(weekly.json.data.range.to, today);

  const yearly = await request("/admin/reports/sales?preset=yearly", { token: adminToken });
  assert.equal(yearly.status, 200);
  assert.equal(yearly.json.data.range.from, `${parts.year}-01-01`);
  assert.equal(yearly.json.data.range.to, `${parts.year}-12-31`);

  const badPreset = await request("/admin/reports/sales?preset=monthly", { token: adminToken });
  assert.equal(badPreset.status, 400);

  const missing = await request("/admin/reports/sales?preset=custom&from=2025-03-01", {
    token: adminToken,
  });
  assert.equal(missing.status, 400);

  const rolledOver = await request(
    "/admin/reports/sales?preset=custom&from=2026-02-30&to=2026-03-01",
    { token: adminToken },
  );
  assert.equal(rolledOver.status, 400);
  assert.equal(rolledOver.json.message, "Enter valid dates as YYYY-MM-DD");

  const backwards = await request(
    "/admin/reports/sales?preset=custom&from=2025-03-10&to=2025-03-01",
    { token: adminToken },
  );
  assert.equal(backwards.status, 400);

  const tooLong = await request(
    "/admin/reports/sales?preset=custom&from=2024-01-01&to=2025-01-02",
    { token: adminToken },
  );
  assert.equal(tooLong.status, 400);
});

test("report endpoints require an admin token", async () => {
  const urls = [
    "/admin/reports/sales?preset=daily",
    "/admin/reports/sales/export?preset=daily&format=pdf",
    "/admin/reports/ledger/export?preset=daily&format=xlsx",
    "/admin/reports/dashboard",
  ];
  for (const url of urls) {
    const anonymous = await request(url);
    assert.equal(anonymous.status, 401, url);
    const shopper = await request(url, { token: userToken });
    assert.equal(shopper.status, 403, url);
  }
});

test("sales export returns a real PDF and a valid five-part XLSX", async () => {
  const pdfRes = await request(
    "/admin/reports/sales/export?preset=custom&from=2025-03-01&to=2025-03-31&format=pdf",
    { token: adminToken, raw: true },
  );
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get("content-type"), "application/pdf");
  assert.match(pdfRes.headers.get("content-disposition"), /attachment; filename="samverse-sales-2025-03-01-to-2025-03-31\.pdf"/);
  assert.equal(pdfRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(pdfRes.headers.get("cache-control"), "no-store");
  assert.equal(pdfRes.buffer.subarray(0, 5).toString("utf8"), "%PDF-");

  const xlsxRes = await request(
    "/admin/reports/sales/export?preset=custom&from=2025-03-01&to=2025-03-31&format=xlsx",
    { token: adminToken, raw: true },
  );
  assert.equal(xlsxRes.status, 200);
  assert.equal(
    xlsxRes.headers.get("content-type"),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  assert.match(xlsxRes.headers.get("content-disposition"), /samverse-sales-2025-03-01-to-2025-03-31\.xlsx/);
  assert.equal(xlsxRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(xlsxRes.headers.get("cache-control"), "no-store");
  assert.equal(xlsxRes.buffer.subarray(0, 4).toString("binary"), "PK\x03\x04");

  const files = readZip(xlsxRes.buffer);
  assert.deepEqual(
    [...files.keys()].sort(),
    [
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ],
  );
  for (const [name, data] of files) {
    assertWellFormedXml(data.toString("utf8"), name);
  }
  const workbook = files.get("xl/workbook.xml").toString("utf8");
  assert.match(workbook, /<sheet name="Sales Report" sheetId="1" r:id="rId1"\/>/);
  const sheet = files.get("xl/worksheets/sheet1.xml").toString("utf8");
  assert.ok(sheet.includes("SAVE10"));
  assert.ok(sheet.includes("WELCOME"));
  assert.ok(sheet.includes("2400"));
  assert.ok(sheet.includes("2300"));
  assert.ok(sheet.includes("A &amp; &lt;B&gt; &quot;C&quot;"));
  assert.equal(/<f[\s>]/.test(sheet), false, "no formula tags");

  const badFormat = await request(
    "/admin/reports/sales/export?preset=daily&format=csv",
    { token: adminToken },
  );
  assert.equal(badFormat.status, 400);
});

test("export row cap rejects ranges that are too large", async () => {
  process.env.REPORT_EXPORT_MAX_ROWS = "1";
  try {
    const res = await request(
      "/admin/reports/sales/export?preset=custom&from=2025-03-01&to=2025-03-31&format=xlsx",
      { token: adminToken },
    );
    assert.equal(res.status, 400);
    assert.match(res.json.message, /more than 1 orders/);
  } finally {
    delete process.env.REPORT_EXPORT_MAX_ROWS;
  }
});

test("ledger book includes cancelled orders and separate summaries", async () => {
  const xlsx = await request(
    "/admin/reports/ledger/export?preset=custom&from=2025-03-01&to=2025-03-31&format=xlsx",
    { token: adminToken, raw: true },
  );
  assert.equal(xlsx.status, 200);
  assert.match(xlsx.headers.get("content-disposition"), /samverse-ledger-2025-03-01-to-2025-03-31\.xlsx/);
  const files = readZip(xlsx.buffer);
  const sheet = files.get("xl/worksheets/sheet1.xml").toString("utf8");
  const workbook = files.get("xl/workbook.xml").toString("utf8");
  assert.match(workbook, /<sheet name="Ledger Book"/);
  const rows = sheetRows(sheet);
  assert.equal(summaryValue(rows, "Orders"), 4);
  assert.equal(summaryValue(rows, "Active totals (Rs.)"), 2300);
  assert.equal(summaryValue(rows, "Cancelled / settled (Rs.)"), 2325);
  assert.equal(summaryValue(rows, "Total refunded (Rs.)"), 1500);
  // Returned orders settle every line at order level, so their refunds are
  // part of the cancelled/settled bucket, not active refunds.
  assert.equal(summaryValue(rows, "Active refunded (incl. partial) (Rs.)"), 0);
  assert.equal(summaryValue(rows, "Net collected (Rs.)"), 2300);

  const ledgerRows = tableRows(sheet, "Order ref");
  assert.equal(ledgerRows.length, 4);
  assert.ok("Order total" in ledgerRows[0] && "Settled" in ledgerRows[0], "ledger-only columns");
  const gross = ledgerRows.reduce((sum, row) => sum + row["Order total"], 0);
  assert.equal(gross, 4625);
  assert.equal(2300 + 2325, gross, "active + cancelled/settled equals gross totals");

  const cancelledRef = await Order.findOne({
    status: "cancelled",
    user: userId,
    "address.name": "Chetan",
  }).select("orderRef");
  assert.ok(cancelledRef);
  const cancelledRow = ledgerRows.find((row) => row["Order ref"] === cancelledRef.orderRef);
  assert.ok(cancelledRow, "fully cancelled row is present");
  assert.equal(cancelledRow.Status, "cancelled");
  assert.equal(cancelledRow["Order total"], 1000);
  assert.equal(cancelledRow.Settled, 1000);
  assert.equal(cancelledRow["Net sales"], 0);
  assert.equal(cancelledRow["Net realized"], 0);
  assert.equal(cancelledRow.Refunded, 1000);

  const pdf = await request(
    "/admin/reports/ledger/export?preset=custom&from=2025-03-01&to=2025-03-31&format=pdf",
    { token: adminToken, raw: true },
  );
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.equal(pdf.buffer.subarray(0, 5).toString("utf8"), "%PDF-");
});

test("dashboard chart buckets exclude cancelled orders and validate params", async () => {
  const monthly = await request("/admin/reports/dashboard?period=monthly&year=2025", {
    token: adminToken,
  });
  assert.equal(monthly.status, 200, JSON.stringify(monthly.json));
  const data = monthly.json.data;
  assert.equal(data.period, "monthly");
  assert.equal(data.year, 2025);
  assert.equal(data.chart.buckets.length, 12);
  const byLabel = Object.fromEntries(data.chart.buckets.map((bucket) => [bucket.label, bucket]));
  assert.equal(byLabel.Mar.orders, 3);
  assert.equal(byLabel.Mar.sales, 2300);
  assert.equal(byLabel.Apr.orders, 1);
  assert.equal(byLabel.May.orders, 1, "May 1 IST order must not fall in April");
  for (const label of ["Jan", "Feb", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]) {
    assert.equal(byLabel[label].orders, 0, label);
    assert.equal(byLabel[label].sales, 0, label);
  }

  const yearly = await request("/admin/reports/dashboard?period=yearly&year=2025", {
    token: adminToken,
  });
  assert.equal(yearly.status, 200);
  const yearlyBuckets = yearly.json.data.chart.buckets;
  assert.deepEqual(yearlyBuckets.map((bucket) => bucket.label), ["2021", "2022", "2023", "2024", "2025"]);
  const y2025 = yearlyBuckets.find((bucket) => bucket.label === "2025");
  assert.equal(y2025.orders, 5);
  assert.equal(y2025.sales, 2300 + 800);
  const y2024 = yearlyBuckets.find((bucket) => bucket.label === "2024");
  assert.equal(y2024.orders, 3);
  assert.equal(y2024.sales, 900000 + 50000 + 32000);
  assert.ok(yearly.json.data.years.includes(2025));

  const badPeriod = await request("/admin/reports/dashboard?period=weekly", {
    token: adminToken,
  });
  assert.equal(badPeriod.status, 400);
  const badYear = await request("/admin/reports/dashboard?period=monthly&year=1999", {
    token: adminToken,
  });
  assert.equal(badYear.status, 400);
  const looseYear = await request("/admin/reports/dashboard?period=monthly&year=2025abc", {
    token: adminToken,
  });
  assert.equal(looseYear.status, 400);
  const defaulted = await request("/admin/reports/dashboard", { token: adminToken });
  assert.equal(defaulted.status, 200);
  assert.equal(defaulted.json.data.chart.buckets.length, 12);
});

test("dashboard top 10 ranks products, categories and brands with snapshot fallbacks", async () => {
  const res = await request("/admin/reports/dashboard?period=monthly&year=2025", {
    token: adminToken,
  });
  assert.equal(res.status, 200);
  const { tops } = res.json.data;

  assert.equal(tops.products[0].id, String(productTop._id));
  assert.equal(tops.products[0].name, `Top Seller Product ${suffix}`);
  assert.ok(tops.products[0].qty >= 900);
  assert.equal(tops.products[0].revenue, 900000);

  const ghost = tops.products.find((row) => row.name === "Ghost Speaker");
  assert.ok(ghost, "deleted product still reported from snapshot");
  assert.equal(ghost.qty, 100);
  const fallback = tops.products.find((row) => row.id === String(productB._id));
  assert.ok(fallback, "live product resolves through lookup");
  assert.equal(fallback.name, `Fallback Live Product ${suffix}`);

  assert.equal(tops.brands[0].name, "ReportBrand");
  assert.equal(tops.brands[0].qty, 902);
  assert.ok(tops.brands.some((row) => row.name === "GhostBrand" && row.qty === 100));
  assert.ok(tops.brands.some((row) => row.name === "LiveBrand" && row.qty === 172));

  assert.equal(tops.categories[0].name, `Report Phones ${suffix}`);
  // Tops are all-time and other test files share this database, so the shared
  // Uncategorised bucket only grows; assert the collapse instead of an exact qty.
  const uncategorised = tops.categories.filter((row) => row.name === "Uncategorised");
  assert.equal(uncategorised.length, 1, "null/deleted categories collapse into one row");
  assert.ok(uncategorised[0].qty >= 102);
  assert.ok(tops.categories.some((row) => row.name === `Report Audio ${suffix}` && row.qty === 172));
  assert.ok(tops.products.length <= 10);
  assert.ok(tops.categories.length <= 10);
  assert.ok(tops.brands.length <= 10);
});

test("partial cancellations, returned COD lines, full cancels and refunds reduce sales consistently", async () => {
  const sales = async (from, to) => {
    const res = await request(
      `/admin/reports/sales?preset=custom&from=${from}&to=${to}&limit=50`,
      { token: adminToken },
    );
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.data;
  };

  const partial = await sales("2023-06-01", "2023-06-30");
  assert.deepEqual(partial.summary, {
    salesCount: 1,
    baseValue: 5000,
    itemDiscount: 0,
    orderAmount: 5000,
    couponDiscount: 500,
    totalDiscount: 500,
    netSales: 4500,
    totalRefunded: 27000,
    netRealized: 4500,
  });
  assert.equal(partial.rows.length, 1);
  assert.equal(partial.rows[0].customer, "Partial Buyer");
  assert.equal(partial.rows[0].orderAmount, 5000);
  assert.equal(partial.rows[0].netSales, 4500);
  assert.equal(partial.rows[0].refundedAmount, 27000);
  assert.equal(partial.rows[0].netRealized, 4500);

  const returned = await sales("2023-07-01", "2023-07-31");
  assert.deepEqual(returned.summary, {
    salesCount: 1,
    baseValue: 800,
    itemDiscount: 0,
    orderAmount: 800,
    couponDiscount: 0,
    totalDiscount: 0,
    netSales: 800,
    totalRefunded: 0,
    netRealized: 800,
  });

  const cancelled = await sales("2023-08-01", "2023-08-31");
  assert.equal(cancelled.summary.salesCount, 0);
  assert.equal(cancelled.summary.netSales, 0);
  assert.equal(cancelled.rows.length, 0);

  const refunded = await sales("2023-09-01", "2023-09-30");
  assert.equal(refunded.summary.netSales, 1000);
  assert.equal(refunded.summary.totalRefunded, 300);
  assert.equal(refunded.summary.netRealized, 700);

  const dashboard = async (query) => {
    const res = await request(`/admin/reports/dashboard?${query}`, { token: adminToken });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.data;
  };
  const monthly = await dashboard("period=monthly&year=2023");
  const byLabel = Object.fromEntries(monthly.chart.buckets.map((bucket) => [bucket.label, bucket]));
  assert.equal(byLabel.Jun.orders, 1);
  assert.equal(byLabel.Jun.sales, 4500);
  assert.equal(byLabel.Jul.orders, 1);
  assert.equal(byLabel.Jul.sales, 800, "returned COD line is excluded without a refund");
  assert.equal(byLabel.Aug.orders, 0);
  assert.equal(byLabel.Aug.sales, 0, "fully cancelled order excluded");
  assert.equal(byLabel.Sep.orders, 1);
  assert.equal(byLabel.Sep.sales, 700, "dashboard total subtracts refundedAmount");

  const yearly = await dashboard("period=yearly&year=2025");
  const bucket2023 = yearly.chart.buckets.find((bucket) => bucket.label === "2023");
  assert.equal(bucket2023.orders, 3);
  assert.equal(bucket2023.sales, 4500 + 800 + 700);

  const tops = monthly.tops;
  const fallback = tops.products.find((row) => row.id === String(productB._id));
  assert.ok(fallback, "kept lines still rank");
  assert.equal(fallback.qty, 172, "kept partial-cancel and returned-COD lines counted");
  assert.equal(fallback.revenue, 38600);
  for (const excluded of [partialCancel, returnedCod, fullCancel]) {
    assert.equal(
      tops.products.some((row) => row.id === String(excluded._id)),
      false,
      `${excluded.name} must not rank`,
    );
  }
  assert.equal(tops.brands.some((row) => row.name === "PartialCancelBrand"), false);
  assert.equal(tops.brands.some((row) => row.name === "ReturnBrand"), false);
  assert.equal(tops.brands.some((row) => row.name === "CancelBrand"), false);

  const ledger = await request(
    "/admin/reports/ledger/export?preset=custom&from=2023-06-01&to=2023-09-30&format=xlsx",
    { token: adminToken, raw: true },
  );
  assert.equal(ledger.status, 200);
  const ledgerSheet = readZip(ledger.buffer).get("xl/worksheets/sheet1.xml").toString("utf8");
  const ledgerSummaryRows = sheetRows(ledgerSheet);
  assert.equal(summaryValue(ledgerSummaryRows, "Active totals (Rs.)"), 6300);
  assert.equal(summaryValue(ledgerSummaryRows, "Cancelled / settled (Rs.)"), 147000);
  assert.equal(summaryValue(ledgerSummaryRows, "Total refunded (Rs.)"), 127300);
  assert.equal(summaryValue(ledgerSummaryRows, "Active refunded (incl. partial) (Rs.)"), 27300);
  assert.equal(summaryValue(ledgerSummaryRows, "Net collected (Rs.)"), 6000);
  assert.equal(ledgerSheet.includes("-21000"), false, "prints computed net collected");

  const ledgerRows = tableRows(ledgerSheet, "Order ref");
  const byCustomer = Object.fromEntries(ledgerRows.map((row) => [row.Customer, row]));
  assert.equal(byCustomer["Partial Buyer"]["Order total"], 31500);
  assert.equal(byCustomer["Partial Buyer"].Settled, 27000);
  assert.equal(byCustomer["Partial Buyer"]["Net sales"], 4500);
  assert.equal(byCustomer["Partial Buyer"]["Net realized"], 4500);
  assert.equal(byCustomer["Returned COD Buyer"]["Order total"], 20800);
  assert.equal(byCustomer["Returned COD Buyer"].Settled, 20000);
  assert.equal(byCustomer["Returned COD Buyer"]["Net sales"], 800);
  assert.equal(byCustomer["Full Cancel Buyer"]["Order total"], 100000);
  assert.equal(byCustomer["Full Cancel Buyer"].Settled, 100000);
  assert.equal(byCustomer["Full Cancel Buyer"]["Net sales"], 0);
  assert.equal(byCustomer["Full Cancel Buyer"]["Net realized"], 0);
  assert.equal(byCustomer["Refund Buyer"]["Order total"], 1000);
  assert.equal(byCustomer["Refund Buyer"].Settled, 0);
  assert.equal(byCustomer["Refund Buyer"]["Net sales"], 1000);
  assert.equal(byCustomer["Refund Buyer"]["Net realized"], 700);

  const gross = ledgerRows.reduce((sum, row) => sum + row["Order total"], 0);
  const rowNetSales = ledgerRows
    .filter((row) => row.Status !== "cancelled")
    .reduce((sum, row) => sum + row["Net sales"], 0);
  assert.equal(gross, 153300);
  assert.equal(6300 + 147000, gross, "active + cancelled/settled equals gross totals");
  assert.equal(rowNetSales, 6300, "partial-cancel and returned rows reconcile with activeTotals");
});

test("cumulative refund beyond settled share reduces netRealized exactly", async () => {
  const res = await request("/admin/reports/sales?preset=custom&from=2022-02-01&to=2022-02-28", {
    token: adminToken,
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const data = res.json.data;
  assert.equal(data.summary.salesCount, 1);
  assert.equal(data.summary.netSales, 400);
  assert.equal(data.summary.totalRefunded, 700);
  assert.equal(data.summary.netRealized, 300, "settled share plus ad-hoc refund is not swallowed");
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].originalTotal, 1000);
  assert.equal(data.rows[0].settledShare, 600);
  assert.equal(data.rows[0].refundedAmount, 700);
  assert.equal(data.rows[0].netRealized, 300);
});

test("legacy cancelled order with stale active item status settles at order level", async () => {
  const sales = await request("/admin/reports/sales?preset=custom&from=2022-03-01&to=2022-03-31", {
    token: adminToken,
  });
  assert.equal(sales.status, 200, JSON.stringify(sales.json));
  assert.equal(sales.json.data.summary.salesCount, 0);
  assert.equal(sales.json.data.rows.length, 0);

  const ledger = await request(
    "/admin/reports/ledger/export?preset=custom&from=2022-03-01&to=2022-03-31&format=xlsx",
    { token: adminToken, raw: true },
  );
  assert.equal(ledger.status, 200);
  const sheet = readZip(ledger.buffer).get("xl/worksheets/sheet1.xml").toString("utf8");
  const rows = sheetRows(sheet);
  assert.equal(summaryValue(rows, "Orders"), 1);
  assert.equal(summaryValue(rows, "Active totals (Rs.)"), 0);
  assert.equal(summaryValue(rows, "Cancelled / settled (Rs.)"), 2500);
  assert.equal(summaryValue(rows, "Net collected (Rs.)"), 0);
  const [row] = tableRows(sheet, "Order ref");
  assert.equal(row.Status, "cancelled");
  assert.equal(row["Order total"], 2500);
  assert.equal(row.Settled, 2500);
  assert.equal(row["Net sales"], 0);
  assert.equal(row["Net realized"], 0);
});

test("fully returned orders stay in sales and dashboard order counts with zero sales", async () => {
  const sales = await request("/admin/reports/sales?preset=custom&from=2022-04-01&to=2022-04-30", {
    token: adminToken,
  });
  assert.equal(sales.status, 200, JSON.stringify(sales.json));
  const data = sales.json.data;
  assert.equal(data.summary.salesCount, 1);
  assert.equal(data.summary.netSales, 0);
  assert.equal(data.summary.netRealized, 0);
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].status, "returned");
  assert.equal(data.rows[0].originalTotal, 1200);
  assert.equal(data.rows[0].settledShare, 1200);

  const dash = await request("/admin/reports/dashboard?period=monthly&year=2022", {
    token: adminToken,
  });
  assert.equal(dash.status, 200, JSON.stringify(dash.json));
  const apr = dash.json.data.chart.buckets.find((bucket) => bucket.label === "Apr");
  assert.equal(apr.orders, 1);
  assert.equal(apr.sales, 0);
});

test("legacy returned order with stale active item status settles at order level", async () => {
  const res = await request("/admin/reports/sales?preset=custom&from=2022-05-01&to=2022-05-31", {
    token: adminToken,
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const data = res.json.data;
  assert.equal(data.summary.salesCount, 1);
  assert.equal(data.summary.netSales, 0);
  assert.equal(data.summary.totalRefunded, 1500);
  assert.equal(data.summary.netRealized, 0);
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].status, "returned");
  assert.equal(data.rows[0].originalTotal, 1500);
  assert.equal(data.rows[0].settledShare, 1500);
  assert.equal(data.rows[0].refundedAmount, 1500);
  assert.equal(data.rows[0].netSales, 0);
  assert.equal(data.rows[0].netRealized, 0);

  const dash = await request("/admin/reports/dashboard?period=monthly&year=2022", {
    token: adminToken,
  });
  assert.equal(dash.status, 200, JSON.stringify(dash.json));
  const may = dash.json.data.chart.buckets.find((bucket) => bucket.label === "May");
  assert.equal(may.orders, 1);
  assert.equal(may.sales, 0);

  const ledger = await request(
    "/admin/reports/ledger/export?preset=custom&from=2022-05-01&to=2022-05-31&format=xlsx",
    { token: adminToken, raw: true },
  );
  assert.equal(ledger.status, 200);
  const sheet = readZip(ledger.buffer).get("xl/worksheets/sheet1.xml").toString("utf8");
  const rows = sheetRows(sheet);
  assert.equal(summaryValue(rows, "Orders"), 1);
  assert.equal(summaryValue(rows, "Active totals (Rs.)"), 0);
  assert.equal(summaryValue(rows, "Cancelled / settled (Rs.)"), 1500);
  assert.equal(summaryValue(rows, "Total refunded (Rs.)"), 1500);
  assert.equal(summaryValue(rows, "Active refunded (incl. partial) (Rs.)"), 0);
  assert.equal(summaryValue(rows, "Net collected (Rs.)"), 0);
});

test("zero-subtotal orders report zero totals instead of NaN", async () => {
  const res = await request("/admin/reports/sales?preset=custom&from=2021-01-01&to=2021-01-31", {
    token: adminToken,
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const data = res.json.data;
  assert.equal(data.summary.salesCount, 1);
  assert.equal(data.summary.netSales, 0);
  assert.equal(data.summary.netRealized, 0);
  assert.equal(data.rows.length, 1);
  assert.equal(Number.isNaN(data.rows[0].netRealized), false);
  assert.equal(data.rows[0].netRealized, 0);
  assert.equal(data.rows[0].settledShare, 0);

  const dash = await request("/admin/reports/dashboard?period=monthly&year=2021", {
    token: adminToken,
  });
  assert.equal(dash.status, 200, JSON.stringify(dash.json));
  const jan = dash.json.data.chart.buckets.find((bucket) => bucket.label === "Jan");
  assert.equal(jan.orders, 1);
  assert.equal(jan.sales, 0);
});

test("coupon delete blocks used coupons and validates ids", async () => {
  const codePrefix = `RPT${suffix.toUpperCase()}`.replace(/[^A-Z0-9]/g, "").slice(0, 12);

  const forbidden = await request("/admin/coupons/000000000000000000000000", {
    token: userToken,
    method: "DELETE",
  });
  assert.equal(forbidden.status, 403);

  const invalid = await request("/admin/coupons/not-an-id", { token: adminToken, method: "DELETE" });
  assert.equal(invalid.status, 400);

  const missing = await request("/admin/coupons/0123456789abcdef01234567", {
    token: adminToken,
    method: "DELETE",
  });
  assert.equal(missing.status, 404);

  const unused = await Coupon.create({ code: `${codePrefix}U${next()}`, type: "flat", value: 10 });
  fixtureIds.coupons.push(unused._id);
  const deleted = await fetch(`${baseUrl}/admin/coupons/${unused._id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(deleted.status, 200);
  assert.equal(await Coupon.exists({ _id: unused._id }), null);

  const used = await Coupon.create({ code: `${codePrefix}D${next()}`, type: "flat", value: 10, usedCount: 2 });
  fixtureIds.coupons.push(used._id);
  const blocked = await fetch(`${baseUrl}/admin/coupons/${used._id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(blocked.status, 409);
  assert.ok(await Coupon.exists({ _id: used._id }));

  const logged = await Coupon.create({ code: `${codePrefix}L${next()}`, type: "flat", value: 10 });
  fixtureIds.coupons.push(logged._id);
  await CouponUse.create({ coupon: logged._id, user: userId, orderRef: `RPT-USE-${next()}` });
  const guarded = await fetch(`${baseUrl}/admin/coupons/${logged._id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(guarded.status, 409);
  assert.ok(await Coupon.exists({ _id: logged._id }));
});
