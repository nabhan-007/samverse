const Order = require("../models/orderModel");
const messages = require("../constants/messages");
const { BAD_REQUEST } = require("../constants/httpStatus");
const { salesPdf, ledgerPdf, salesXlsx, ledgerXlsx } = require("../utils/reportExport");

// Atlas hosts resolve local time as UTC; orders are Indian-storefront dates.
const reportTz = () => process.env.REPORT_TZ || "Asia/Kolkata";

const DAY_MS = 86400000;
const MAX_RANGE_DAYS = 366;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_LABEL = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PRESETS = ["daily", "weekly", "yearly", "custom"];

const fail = (message, status = BAD_REQUEST) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const exportRowCap = () => {
  const raw = Number(process.env.REPORT_EXPORT_MAX_ROWS);
  return Number.isInteger(raw) && raw > 0 ? raw : 5000;
};

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const tzParts = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const out = {};
  for (const part of parts) if (part.type !== "literal") out[part.type] = Number(part.value);
  return out;
};

const offsetAt = (ms, timeZone) => {
  const p = tzParts(new Date(ms), timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};

// Wall-clock time in `timeZone` -> UTC Date. A second pass covers DST shifts.
const zonedTime = (year, month, day, timeZone) => {
  const wall = Date.UTC(year, month - 1, day);
  const offset = offsetAt(wall, timeZone);
  let utc = wall - offset;
  const check = offsetAt(utc, timeZone);
  if (check !== offset) utc = wall - check;
  return new Date(utc);
};

const todayIn = (timeZone) => {
  const p = tzParts(new Date(), timeZone);
  return { year: p.year, month: p.month, day: p.day };
};

const addDays = (ymd, days) => {
  const d = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};

const dayNumber = (ymd) => Math.round(Date.UTC(ymd.year, ymd.month - 1, ymd.day) / DAY_MS);

const parseDateOnly = (value) => {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!DATE_ONLY.test(raw)) return null;
  const [year, month, day] = raw.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
};

const fmtDay = ({ year, month, day }) =>
  `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const sameDay = (a, b) => a.year === b.year && a.month === b.month && a.day === b.day;

const resolveRange = (query = {}) => {
  const timeZone = reportTz();
  const rawPreset = query.preset === undefined || query.preset === "" ? "daily" : query.preset;
  if (!PRESETS.includes(rawPreset)) fail(messages.report.presetInvalid);
  const preset = rawPreset;
  const today = todayIn(timeZone);
  let from;
  let to;

  if (preset === "custom") {
    if (!query.from || !query.to) fail(messages.report.datesRequired);
    from = parseDateOnly(query.from);
    to = parseDateOnly(query.to);
    if (!from || !to) fail(messages.report.dateInvalid);
  } else if (preset === "daily") {
    from = today;
    to = today;
  } else if (preset === "weekly") {
    from = addDays(today, -6);
    to = today;
  } else {
    from = { year: today.year, month: 1, day: 1 };
    to = { year: today.year, month: 12, day: 31 };
  }

  const span = dayNumber(to) - dayNumber(from) + 1;
  if (span < 1) fail(messages.report.datesOrder);
  if (span > MAX_RANGE_DAYS) fail(messages.report.rangeTooLong(MAX_RANGE_DAYS));

  const fromAt = zonedTime(from.year, from.month, from.day, timeZone);
  const afterTo = addDays(to, 1);
  const toAt = zonedTime(afterTo.year, afterTo.month, afterTo.day, timeZone);
  return {
    preset,
    timeZone,
    from: fmtDay(from),
    to: fmtDay(to),
    fromAt,
    toAt,
    label: sameDay(from, to) ? fmtDay(from) : `${fmtDay(from)} to ${fmtDay(to)}`,
  };
};

const formatReportDate = (value) => {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: reportTz(),
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
};

const SETTLED_ITEM_STATUSES = ["cancelled", "returned"];
const settledLineExpr = { $in: ["$$it.status", SETTLED_ITEM_STATUSES] };

// Cancelled and returned lines leave sales with their prorated discounted
// share (same rounding as orderAmounts.settledShare); refunds only reduce
// netRealized beyond that share so they are never subtracted twice.
const reportAmountStages = [
  {
    $addFields: {
      customer: { $ifNull: ["$address.name", ""] },
      allItems: { $ifNull: ["$items", []] },
    },
  },
  {
    $addFields: {
      activeItems: {
        $filter: {
          input: "$allItems",
          as: "it",
          cond: {
            // Legacy cancelled orders can carry stale active line statuses;
            // the order-level status settles every line.
            $and: [{ $ne: ["$status", "cancelled"] }, { $not: [settledLineExpr] }],
          },
        },
      },
      settledItems: {
        $filter: { input: "$allItems", as: "it", cond: settledLineExpr },
      },
    },
  },
  {
    $addFields: {
      itemDiscount: {
        $sum: {
          $map: {
            input: "$activeItems",
            as: "it",
            in: {
              $multiply: [
                { $max: [0, { $subtract: [{ $ifNull: ["$$it.originalPrice", "$$it.price"] }, "$$it.price"] }] },
                "$$it.quantity",
              ],
            },
          },
        },
      },
      orderAmount: {
        $sum: {
          $map: { input: "$activeItems", as: "it", in: { $ifNull: ["$$it.lineTotal", 0] } },
        },
      },
      settledCount: { $size: "$settledItems" },
      totalCount: { $size: "$allItems" },
      settledSubtotal: {
        $sum: {
          $map: { input: "$settledItems", as: "it", in: { $ifNull: ["$$it.lineTotal", 0] } },
        },
      },
    },
  },
  {
    $addFields: {
      settledShare: {
        $cond: [
          { $eq: ["$status", "cancelled"] },
          "$total",
          {
            $cond: [
              { $eq: ["$settledCount", 0] },
              0,
              {
                $cond: [
                  { $eq: ["$settledCount", "$totalCount"] },
                  "$total",
                  {
                    $cond: [
                      { $gt: ["$subtotal", 0] },
                      {
                        $min: [
                          "$total",
                          {
                            $floor: {
                              $add: [
                                { $divide: [{ $multiply: ["$total", "$settledSubtotal"] }, "$subtotal"] },
                                0.5,
                              ],
                            },
                          },
                        ],
                      },
                      0,
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  },
  {
    $addFields: {
      // Orders have no shipping/fee fields: total = subtotal - totalDiscount
      // (couponService), so settledShare prorates exactly against total.
      couponDiscount: {
        $min: [
          { $ifNull: ["$totalDiscount", 0] },
          { $max: [0, { $subtract: [{ $add: ["$orderAmount", "$settledShare"] }, "$total"] }] },
        ],
      },
      netSales: { $max: [0, { $subtract: ["$total", "$settledShare"] }] },
      // max() assumes refundedAmount only covers settled lines
      // (orderService.settleRefund writes the cumulative settled share). An
      // ad-hoc partial refund on an active line below settledShare would be
      // swallowed; track settled and active refunds separately if those are added.
      netRealized: {
        $max: [
          0,
          {
            $subtract: [
              "$total",
              {
                $min: [
                  "$total",
                  { $max: ["$settledShare", { $ifNull: ["$refundedAmount", 0] }] },
                ],
              },
            ],
          },
        ],
      },
    },
  },
];

const rowProjection = {
  _id: 0,
  orderRef: 1,
  createdAt: 1,
  customer: 1,
  status: 1,
  paymentMethod: 1,
  paymentStatus: 1,
  itemDiscount: 1,
  orderAmount: 1,
  couponDiscount: 1,
  netSales: 1,
  refundedAmount: { $ifNull: ["$refundedAmount", 0] },
  netRealized: 1,
  originalTotal: "$total",
  settledShare: 1,
};

const decorateRow = (row) => ({
  orderRef: row.orderRef,
  createdAt: row.createdAt,
  date: formatReportDate(row.createdAt),
  customer: row.customer || "",
  status: row.status,
  paymentMethod: row.paymentMethod || "cod",
  paymentStatus: row.paymentStatus || "pending",
  orderAmount: row.orderAmount || 0,
  itemDiscount: row.itemDiscount || 0,
  baseValue: (row.orderAmount || 0) + (row.itemDiscount || 0),
  couponDiscount: row.couponDiscount || 0,
  netSales: row.netSales || 0,
  refundedAmount: row.refundedAmount || 0,
  netRealized: row.netRealized || 0,
  originalTotal: row.originalTotal || 0,
  settledShare: row.settledShare || 0,
});

const groupFields = {
  orderAmount: { $sum: "$orderAmount" },
  itemDiscount: { $sum: "$itemDiscount" },
  couponDiscount: { $sum: "$couponDiscount" },
  netSales: { $sum: "$netSales" },
  totalRefunded: { $sum: { $ifNull: ["$refundedAmount", 0] } },
  netRealized: { $sum: "$netRealized" },
};

const buildSalesSummary = (raw = {}) => {
  const orderAmount = raw.orderAmount || 0;
  const itemDiscount = raw.itemDiscount || 0;
  const couponDiscount = raw.couponDiscount || 0;
  const netSales = raw.netSales || 0;
  const totalRefunded = raw.totalRefunded || 0;
  const netRealized = raw.netRealized || 0;
  return {
    salesCount: raw.salesCount || 0,
    baseValue: orderAmount + itemDiscount,
    itemDiscount,
    orderAmount,
    couponDiscount,
    totalDiscount: itemDiscount + couponDiscount,
    netSales,
    totalRefunded,
    netRealized,
  };
};

const salesAggregate = async (match, { skip = 0, limit = 10 } = {}) => {
  const [result] = await Order.aggregate([
    { $match: match },
    ...reportAmountStages,
    {
      $facet: {
        summary: [{ $group: { _id: null, salesCount: { $sum: 1 }, ...groupFields } }],
        coupons: [
          { $unwind: "$discounts" },
          {
            $group: {
              _id: { $toUpper: "$discounts.code" },
              uses: { $sum: 1 },
              discount: { $sum: "$discounts.discount" },
            },
          },
          { $sort: { uses: -1, discount: -1, _id: 1 } },
        ],
        total: [{ $count: "count" }],
        rows: [
          { $sort: { createdAt: -1, _id: 1 } },
          { $skip: skip },
          { $limit: limit },
          { $project: rowProjection },
        ],
      },
    },
  ]);
  return result || { summary: [], coupons: [], total: [], rows: [] };
};

const salesReport = async (query = {}) => {
  const range = resolveRange(query);
  const page = Math.max(toInt(query.page, 1), 1);
  const limit = Math.min(Math.max(toInt(query.limit, 50), 1), 200);
  // Returned orders stay counted; fully returned lines simply settle to zero.
  const match = {
    createdAt: { $gte: range.fromAt, $lt: range.toAt },
    status: { $ne: "cancelled" },
  };
  const result = await salesAggregate(match, { skip: (page - 1) * limit, limit });
  const total = result.total[0]?.count || 0;
  return {
    range: { preset: range.preset, from: range.from, to: range.to, label: range.label },
    summary: buildSalesSummary(result.summary[0]),
    coupons: result.coupons.map((coupon) => ({
      code: coupon._id,
      uses: coupon.uses,
      discount: coupon.discount,
    })),
    rows: result.rows.map(decorateRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    },
  };
};

const salesExportData = async (query = {}) => {
  const range = resolveRange(query);
  const cap = exportRowCap();
  // Same non-cancelled rule as the on-screen sales report (returned orders count).
  const match = {
    createdAt: { $gte: range.fromAt, $lt: range.toAt },
    status: { $ne: "cancelled" },
  };
  if ((await Order.countDocuments(match)) > cap) fail(messages.report.tooManyRows(cap));
  const result = await salesAggregate(match, { skip: 0, limit: cap + 1 });
  if (result.rows.length > cap) fail(messages.report.tooManyRows(cap));
  return {
    range: { preset: range.preset, from: range.from, to: range.to, label: range.label },
    summary: buildSalesSummary(result.summary[0]),
    coupons: result.coupons.map((coupon) => ({
      code: coupon._id,
      uses: coupon.uses,
      discount: coupon.discount,
    })),
    rows: result.rows.map(decorateRow),
  };
};

const ledgerAggregate = async (match, { skip = 0, limit = 10 } = {}) => {
  const [result] = await Order.aggregate([
    { $match: match },
    ...reportAmountStages,
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              orders: { $sum: 1 },
              activeTotals: {
                $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 0, "$netSales"] },
              },
              // Cancelled orders contribute their full total; other orders
              // contribute their settled share. Keeps activeTotals +
              // cancelledAmount equal to gross order totals in range.
              cancelledAmount: {
                $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, "$total", "$settledShare"] },
              },
              totalRefunded: { $sum: { $ifNull: ["$refundedAmount", 0] } },
              activeRefunded: {
                $sum: {
                  $cond: [
                    { $eq: ["$status", "cancelled"] },
                    0,
                    { $ifNull: ["$refundedAmount", 0] },
                  ],
                },
              },
              netCollected: {
                $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 0, "$netRealized"] },
              },
            },
          },
        ],
        total: [{ $count: "count" }],
        rows: [
          { $sort: { createdAt: -1, _id: 1 } },
          { $skip: skip },
          { $limit: limit },
          { $project: rowProjection },
        ],
      },
    },
  ]);
  return result || { summary: [], total: [], rows: [] };
};

const ledgerSummary = (raw = {}) => {
  const activeTotals = raw.activeTotals || 0;
  const activeRefunded = raw.activeRefunded || 0;
  return {
    orders: raw.orders || 0,
    activeTotals,
    cancelledAmount: raw.cancelledAmount || 0,
    totalRefunded: raw.totalRefunded || 0,
    activeRefunded,
    netCollected: raw.netCollected || 0,
  };
};

const ledgerExportData = async (query = {}) => {
  const range = resolveRange(query);
  const cap = exportRowCap();
  const match = { createdAt: { $gte: range.fromAt, $lt: range.toAt } };
  if ((await Order.countDocuments(match)) > cap) fail(messages.report.tooManyRows(cap));
  const result = await ledgerAggregate(match, { skip: 0, limit: cap + 1 });
  if (result.rows.length > cap) fail(messages.report.tooManyRows(cap));
  return {
    range: { preset: range.preset, from: range.from, to: range.to, label: range.label },
    summary: ledgerSummary(result.summary[0]),
    rows: result.rows.map(decorateRow),
  };
};

const fileStem = (prefix, range) =>
  range.from === range.to ? `${prefix}-${range.from}` : `${prefix}-${range.from}-to-${range.to}`;

const FORMATS = {
  pdf: {
    contentType: "application/pdf",
    build: (kind, report) => (kind === "ledger" ? ledgerPdf(report) : salesPdf(report)),
  },
  xlsx: {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    build: (kind, report) => (kind === "ledger" ? ledgerXlsx(report) : salesXlsx(report)),
  },
};

const exportReport = async (kind, query = {}) => {
  const format = String(query.format || "").toLowerCase();
  if (!FORMATS[format]) fail(messages.report.formatInvalid);
  const report = kind === "ledger" ? await ledgerExportData(query) : await salesExportData(query);
  const buffer = await FORMATS[format].build(kind, report);
  const prefix = kind === "ledger" ? "samverse-ledger" : "samverse-sales";
  return {
    buffer,
    contentType: FORMATS[format].contentType,
    filename: `${fileStem(prefix, report.range)}.${format}`,
  };
};

const topSales = async () => {
  const [result] = await Order.aggregate([
    { $match: { status: { $ne: "cancelled" } } },
    { $unwind: "$items" },
    { $match: { "items.status": { $nin: SETTLED_ITEM_STATUSES } } },
    {
      $group: {
        _id: { product: "$items.product", brand: "$items.brand", category: "$items.category" },
        snapshotName: { $max: "$items.name" },
        qty: { $sum: "$items.quantity" },
        revenue: { $sum: { $multiply: ["$items.quantity", "$items.price"] } },
      },
    },
    { $lookup: { from: "products", localField: "_id.product", foreignField: "_id", as: "productDoc" } },
    { $set: { product: { $arrayElemAt: ["$productDoc", 0] } } },
    {
      $set: {
        productName: { $ifNull: ["$product.name", "$snapshotName"] },
        resolvedBrand: {
          $let: {
            vars: {
              snap: { $trim: { input: { $ifNull: ["$_id.brand", ""] } } },
              live: { $trim: { input: { $ifNull: ["$product.brand", ""] } } },
            },
            in: {
              $cond: [
                { $gt: ["$$snap", ""] },
                "$$snap",
                { $cond: [{ $gt: ["$$live", ""] }, "$$live", "Unknown"] },
              ],
            },
          },
        },
        resolvedCategory: { $ifNull: ["$_id.category", "$product.category"] },
      },
    },
    { $lookup: { from: "categories", localField: "resolvedCategory", foreignField: "_id", as: "categoryDoc" } },
    {
      $set: {
        categoryName: {
          $ifNull: [{ $arrayElemAt: ["$categoryDoc.name", 0] }, "Uncategorised"],
        },
        // Deleted categories collapse into one Uncategorised row instead of one row per id.
        categoryKey: {
          $cond: [{ $gt: [{ $size: { $ifNull: ["$categoryDoc", []] } }, 0] }, "$resolvedCategory", null],
        },
        brandKey: { $toLower: "$resolvedBrand" },
      },
    },
    {
      $facet: {
        products: [
          {
            $group: {
              _id: "$_id.product",
              name: { $first: "$productName" },
              qty: { $sum: "$qty" },
              revenue: { $sum: "$revenue" },
            },
          },
          { $sort: { qty: -1, revenue: -1, _id: 1 } },
          { $limit: 10 },
        ],
        categories: [
          {
            $group: {
              _id: "$categoryKey",
              name: { $first: "$categoryName" },
              qty: { $sum: "$qty" },
              revenue: { $sum: "$revenue" },
            },
          },
          { $sort: { qty: -1, revenue: -1, _id: 1 } },
          { $limit: 10 },
        ],
        brands: [
          // Same lowercase brand can be spelled differently across orders; pick one label deterministically.
          { $sort: { resolvedBrand: 1, _id: 1 } },
          {
            $group: {
              _id: "$brandKey",
              name: { $first: "$resolvedBrand" },
              qty: { $sum: "$qty" },
              revenue: { $sum: "$revenue" },
            },
          },
          { $sort: { qty: -1, revenue: -1, _id: 1 } },
          { $limit: 10 },
        ],
      },
    },
  ]);

  const facet = result || {};
  const mapRows = (rows = [], keyed = true) =>
    rows.map((row) => ({
      id: keyed && row._id ? String(row._id) : String(row._id ?? ""),
      name: row.name,
      qty: row.qty,
      revenue: row.revenue,
    }));
  return {
    products: mapRows(facet.products),
    categories: mapRows(facet.categories),
    brands: facet.brands?.map((row) => ({ id: String(row._id ?? ""), name: row.name, qty: row.qty, revenue: row.revenue })) || [],
  };
};

const dashboard = async (query = {}) => {
  const timeZone = reportTz();
  const period =
    query.period === undefined || query.period === "" ? "monthly" : String(query.period);
  if (!["monthly", "yearly"].includes(period)) fail(messages.report.periodInvalid);

  const currentYear = todayIn(timeZone).year;
  const rawYear = query.year;
  const parsedYear =
    rawYear === undefined || rawYear === ""
      ? currentYear
      : /^\d{4}$/.test(String(rawYear)) && Number.isInteger(Number(rawYear))
        ? Number(rawYear)
        : NaN;
  if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > currentYear + 1) {
    fail(messages.report.yearInvalid);
  }

  const startYear = period === "yearly" ? parsedYear - 4 : parsedYear;
  const fromAt = zonedTime(startYear, 1, 1, timeZone);
  const toAt = zonedTime(parsedYear + 1, 1, 1, timeZone);
  const groupId =
    period === "yearly"
      ? { $year: { date: "$createdAt", timezone: timeZone } }
      : { $month: { date: "$createdAt", timezone: timeZone } };

  // Non-cancelled orders count, including fully returned orders (sales 0).
  const raw = await Order.aggregate([
    { $match: { createdAt: { $gte: fromAt, $lt: toAt }, status: { $ne: "cancelled" } } },
    ...reportAmountStages,
    { $group: { _id: groupId, orders: { $sum: 1 }, sales: { $sum: "$netRealized" } } },
  ]);
  const byKey = new Map(raw.map((bucket) => [Number(bucket._id), bucket]));

  const buckets =
    period === "monthly"
      ? MONTH_LABEL.map((label, index) => {
          const bucket = byKey.get(index + 1);
          return { key: index + 1, label, orders: bucket?.orders || 0, sales: bucket?.sales || 0 };
        })
      : Array.from({ length: 5 }, (_, index) => {
          const year = startYear + index;
          const bucket = byKey.get(year);
          return { key: year, label: String(year), orders: bucket?.orders || 0, sales: bucket?.sales || 0 };
        });

  const tops = await topSales();
  const years = Array.from({ length: 5 }, (_, index) => currentYear - index);
  return {
    period,
    year: parsedYear,
    years,
    chart: { period, year: parsedYear, buckets },
    tops,
  };
};

module.exports = {
  resolveRange,
  salesReport,
  salesExportData,
  ledgerExportData,
  exportReport,
  dashboard,
  formatReportDate,
  zonedTime,
};
