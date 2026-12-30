const PDFDocument = require("pdfkit");
const { buildXlsx } = require("./xlsx");

// Helvetica has no rupee glyph, so PDF amounts print as "Rs.".
const BRAND = "#1a44d6";
const INK = "#0f172a";
const MUTED = "#64748b";
const RULE = "#e2e8f0";
const MARGIN = 36;

const rupees = (value) => `Rs. ${Number(value || 0).toLocaleString("en-IN")}`;
const paymentText = (row) => `${row.paymentMethod} ${row.paymentStatus}`;

const ORDER_HEADERS = [
  "Order ref",
  "Date",
  "Customer",
  "Status",
  "Payment",
  "Order amount",
  "Offer discount",
  "Coupon discount",
  "Net sales",
  "Refunded",
  "Net realized",
];

const orderCells = (row) => [
  row.orderRef,
  row.date,
  row.customer || "-",
  row.status,
  paymentText(row),
  row.orderAmount,
  row.itemDiscount,
  row.couponDiscount,
  row.netSales,
  row.refundedAmount,
  row.netRealized,
];

const orderRowForXlsx = (row) => [
  row.orderRef,
  row.date,
  row.customer || "-",
  row.status,
  paymentText(row),
  row.orderAmount,
  row.itemDiscount,
  row.couponDiscount,
  row.netSales,
  row.refundedAmount,
  row.netRealized,
];

const LEDGER_HEADERS = [...ORDER_HEADERS, "Order total", "Settled"];

const ledgerCells = (row) => [...orderCells(row), row.originalTotal, row.settledShare];

const ledgerRowForXlsx = (row) => [...orderRowForXlsx(row), row.originalTotal, row.settledShare];

const orderColumns = () => [
  { label: "Order ref", width: 92 },
  { label: "Date", width: 88 },
  { label: "Customer", width: 86 },
  { label: "Status", width: 48 },
  { label: "Payment", width: 62 },
  { label: "Order amount", width: 66, align: "right" },
  { label: "Offer disc.", width: 56, align: "right" },
  { label: "Coupon disc.", width: 58, align: "right" },
  { label: "Net sales", width: 64, align: "right" },
  { label: "Refunded", width: 56, align: "right" },
  { label: "Net realized", width: 62, align: "right" },
];

// Sums to 758pt, inside the A4 landscape content width of ~770pt.
const ledgerColumns = () => [
  { label: "Order ref", width: 80 },
  { label: "Date", width: 74 },
  { label: "Customer", width: 78 },
  { label: "Status", width: 44 },
  { label: "Payment", width: 56 },
  { label: "Order amount", width: 58, align: "right" },
  { label: "Offer disc.", width: 46, align: "right" },
  { label: "Coupon disc.", width: 56, align: "right" },
  { label: "Net sales", width: 54, align: "right" },
  { label: "Refunded", width: 52, align: "right" },
  { label: "Net realized", width: 58, align: "right" },
  { label: "Order total", width: 56, align: "right" },
  { label: "Settled", width: 46, align: "right" },
];

const drawTable = (doc, table, startY, contentWidth) => {
  let y = startY;
  const bottom = () => doc.page.height - 46;
  const left = MARGIN;
  const { columns, rows, title } = table;

  const drawHeader = (withTitle) => {
    if (withTitle && title) {
      doc.font("Helvetica-Bold").fontSize(11).fillColor(INK).text(title, left, y);
      y += 18;
    }
    doc.rect(left, y, contentWidth, 18).fill("#f1f5f9");
    let x = left;
    doc.font("Helvetica-Bold").fontSize(7.5);
    columns.forEach((col) => {
      doc.fillColor(MUTED).text(col.label, x + 3, y + 5, {
        width: col.width - 6,
        align: col.align || "left",
        lineBreak: false,
      });
      x += col.width;
    });
    y += 18;
  };

  drawHeader(true);
  doc.font("Helvetica").fontSize(7.5).fillColor(INK);
  if (!rows.length) {
    doc.fillColor(MUTED).text("No records in this range.", left, y + 6);
    return y + 22;
  }

  for (const row of rows) {
    let rowHeight = 14;
    columns.forEach((col, index) => {
      const h = doc.heightOfString(String(row[index] ?? ""), { width: col.width - 6 });
      rowHeight = Math.max(rowHeight, Math.ceil(h) + 6);
    });
    if (y + rowHeight > bottom()) {
      doc.addPage();
      y = MARGIN;
      drawHeader(false);
    }
    let x = left;
    columns.forEach((col, index) => {
      doc.fillColor(INK).text(String(row[index] ?? ""), x + 3, y + 3, {
        width: col.width - 6,
        align: col.align || "left",
      });
      x += col.width;
    });
    doc.moveTo(left, y + rowHeight).lineTo(left + contentWidth, y + rowHeight).strokeColor(RULE).lineWidth(0.5).stroke();
    y += rowHeight;
  }
  return y;
};

const addFooters = (doc) => {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 28;
    doc.font("Helvetica").fontSize(7).fillColor(MUTED);
    doc.text("Samverse", MARGIN, y, { lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, MARGIN, y, {
      width: doc.page.width - MARGIN * 2,
      align: "right",
      lineBreak: false,
    });
    doc.page.margins.bottom = bottomMargin;
  }
};

const buildPdf = (options) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: MARGIN,
      bufferPages: true,
      info: { Title: options.title, Author: "Samverse" },
    });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    try {
      const contentWidth = doc.page.width - MARGIN * 2;
      let y = MARGIN;
      doc.font("Helvetica-Bold").fontSize(9).fillColor(BRAND).text("SAMVERSE", MARGIN, y);
      y += 16;
      doc.font("Helvetica-Bold").fontSize(16).fillColor(INK).text(options.title, MARGIN, y);
      y += 20;
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(options.subtitle, MARGIN, y);
      y += 22;

      if (options.summary?.length) {
        const colWidth = contentWidth / 3;
        for (let i = 0; i < options.summary.length; i += 3) {
          options.summary.slice(i, i + 3).forEach(([label, value], j) => {
            const x = MARGIN + j * colWidth;
            doc.font("Helvetica").fontSize(7.5).fillColor(MUTED).text(label, x, y, { width: colWidth - 8 });
            doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(String(value), x, y + 11, { width: colWidth - 8 });
          });
          y += 30;
        }
        y += 6;
      }

      if (options.couponTable) {
        y = drawTable(doc, options.couponTable, y, contentWidth) + 12;
      }
      if (options.table) {
        y = drawTable(doc, options.table, y, contentWidth);
      }
      addFooters(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });

const couponColumns = () => [
  { label: "Code", width: 130 },
  { label: "Uses", width: 70, align: "right" },
  { label: "Total discount", width: 120, align: "right" },
];

const salesPdf = (report) =>
  buildPdf({
    title: "Sales Report",
    subtitle: `Range: ${report.range.label} (${report.range.preset})`,
    summary: [
      ["Sales count", report.summary.salesCount],
      ["Base value", rupees(report.summary.baseValue)],
      ["Offer discount", rupees(report.summary.itemDiscount)],
      ["Order amount", rupees(report.summary.orderAmount)],
      ["Coupon discount", rupees(report.summary.couponDiscount)],
      ["Total discount", rupees(report.summary.totalDiscount)],
      ["Net sales", rupees(report.summary.netSales)],
      ["Refunded", rupees(report.summary.totalRefunded)],
      ["Net realized", rupees(report.summary.netRealized)],
    ],
    couponTable: {
      title: "Coupon breakdown",
      columns: couponColumns(),
      rows: report.coupons.map((coupon) => [coupon.code, String(coupon.uses), rupees(coupon.discount)]),
    },
    table: {
      title: "Orders",
      columns: orderColumns(),
      rows: report.rows.map(orderCells),
    },
  });

const ledgerPdf = (report) =>
  buildPdf({
    title: "Ledger Book",
    subtitle: `Range: ${report.range.label} (${report.range.preset})`,
    summary: [
      ["Orders", report.summary.orders],
      ["Active totals", rupees(report.summary.activeTotals)],
      ["Cancelled / settled", rupees(report.summary.cancelledAmount)],
      ["Total refunded", rupees(report.summary.totalRefunded)],
      ["Active refunded (incl. partial)", rupees(report.summary.activeRefunded)],
      ["Net collected", rupees(report.summary.netCollected)],
    ],
    table: {
      title: "Orders (including cancelled)",
      columns: ledgerColumns(),
      rows: report.rows.map(ledgerCells),
    },
  });

const salesXlsx = (report) =>
  buildXlsx({
    sheet: "Sales Report",
    rows: [
      ["Samverse Sales Report"],
      ["Range", report.range.label],
      [],
      ["Summary"],
      ["Sales count", report.summary.salesCount],
      ["Base value (Rs.)", report.summary.baseValue],
      ["Offer discount (Rs.)", report.summary.itemDiscount],
      ["Order amount (Rs.)", report.summary.orderAmount],
      ["Coupon discount (Rs.)", report.summary.couponDiscount],
      ["Total discount (Rs.)", report.summary.totalDiscount],
      ["Net sales (Rs.)", report.summary.netSales],
      ["Refunded (Rs.)", report.summary.totalRefunded],
      ["Net realized (Rs.)", report.summary.netRealized],
      [],
      ["Coupon breakdown"],
      ["Code", "Uses", "Total discount (Rs.)"],
      ...report.coupons.map((coupon) => [coupon.code, coupon.uses, coupon.discount]),
      [],
      ["Orders"],
      ORDER_HEADERS,
      ...report.rows.map(orderRowForXlsx),
    ],
  });

const ledgerXlsx = (report) =>
  buildXlsx({
    sheet: "Ledger Book",
    rows: [
      ["Samverse Ledger Book"],
      ["Range", report.range.label],
      [],
      ["Summary"],
      ["Orders", report.summary.orders],
      ["Active totals (Rs.)", report.summary.activeTotals],
      ["Cancelled / settled (Rs.)", report.summary.cancelledAmount],
      ["Total refunded (Rs.)", report.summary.totalRefunded],
      ["Active refunded (incl. partial) (Rs.)", report.summary.activeRefunded],
      ["Net collected (Rs.)", report.summary.netCollected],
      [],
      ["Orders (including cancelled)"],
      LEDGER_HEADERS,
      ...report.rows.map(ledgerRowForXlsx),
    ],
  });

module.exports = { salesPdf, ledgerPdf, salesXlsx, ledgerXlsx };
