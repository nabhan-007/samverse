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
let productA;
let productB;
let productTop;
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
  fixtureIds.categories.push(categoryA._id, categoryB._id);

  const images = (slug) =>
    [1, 2, 3].map((index) => ({
      url: `https://example.com/report/${slug}-${index}.jpg`,
      publicId: `report-${slug}-${index}`,
    }));
  productA = await Product.create({ name: `Report Product A ${suffix}`, slug: `report-product-a-${suffix}`, brand: "ReportBrand", category: categoryA._id, images: images("a"), mrp: 1000, price: 800, stock: 5000, status: "active" });
  productB = await Product.create({ name: `Fallback Live Product ${suffix}`, slug: `report-product-b-${suffix}`, brand: "LiveBrand", category: categoryB._id, images: images("b"), mrp: 500, price: 400, stock: 5000, status: "active" });
  productTop = await Product.create({ name: `Top Seller Product ${suffix}`, slug: `report-product-top-${suffix}`, brand: "ReportBrand", category: categoryA._id, images: images("top"), mrp: 1200, price: 1000, stock: 5000, status: "active" });
  fixtureIds.products.push(productA._id, productB._id, productTop._id);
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
    baseValue: 4600,
    itemDiscount: 800,
    orderAmount: 3800,
    couponDiscount: 175,
    totalDiscount: 975,
    netSales: 3625,
    totalRefunded: 500,
    netRealized: 3125,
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
  assert.equal(returned.itemDiscount, 0);
  assert.equal(returned.refundedAmount, 500);
  assert.equal(returned.netSales, 1325);
  assert.equal(returned.netRealized, 825);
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
  assert.ok(sheet.includes("3800"));
  assert.ok(sheet.includes("3125"));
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
  const [ledgerData] = await Promise.all([
    (async () => {
      const xlsx = await request(
        "/admin/reports/ledger/export?preset=custom&from=2025-03-01&to=2025-03-31&format=xlsx",
        { token: adminToken, raw: true },
      );
      assert.equal(xlsx.status, 200);
      assert.match(xlsx.headers.get("content-disposition"), /samverse-ledger-2025-03-01-to-2025-03-31\.xlsx/);
      return xlsx;
    })(),
  ]);
  const files = readZip(ledgerData.buffer);
  const sheet = files.get("xl/worksheets/sheet1.xml").toString("utf8");
  const workbook = files.get("xl/workbook.xml").toString("utf8");
  assert.match(workbook, /<sheet name="Ledger Book"/);
  assert.ok(sheet.includes("cancelled"));
  assert.ok(sheet.includes("3625"), "active totals");
  assert.ok(sheet.includes("1000"), "cancelled amount");
  assert.ok(sheet.includes("1500"), "total refunded");
  assert.ok(sheet.includes("Active refunded (Rs.)"), "active refunded row");
  assert.ok(sheet.includes("3125"), "net collected");
  const cancelledRef = await Order.findOne({ status: "cancelled", user: userId }).select("orderRef");
  assert.ok(sheet.includes(cancelledRef.orderRef));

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
  assert.equal(byLabel.Mar.sales, 3625);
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
  assert.equal(y2025.sales, 3625 + 800);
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
  assert.equal(tops.brands[0].qty, 905);
  assert.ok(tops.brands.some((row) => row.name === "GhostBrand" && row.qty === 100));
  assert.ok(tops.brands.some((row) => row.name === "LiveBrand" && row.qty === 83));

  assert.equal(tops.categories[0].name, `Report Phones ${suffix}`);
  // Tops are all-time and other test files share this database, so the shared
  // Uncategorised bucket only grows; assert the collapse instead of an exact qty.
  const uncategorised = tops.categories.filter((row) => row.name === "Uncategorised");
  assert.equal(uncategorised.length, 1, "null/deleted categories collapse into one row");
  assert.ok(uncategorised[0].qty >= 102);
  assert.ok(tops.categories.some((row) => row.name === `Report Audio ${suffix}` && row.qty === 83));
  assert.ok(tops.products.length <= 10);
  assert.ok(tops.categories.length <= 10);
  assert.ok(tops.brands.length <= 10);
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
