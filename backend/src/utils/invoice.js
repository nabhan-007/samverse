const PDFDocument = require("pdfkit");
const { activeSubtotal, dueAfterDiscount } = require("./orderAmounts");

// Standard PDF fonts have no rupee glyph, so amounts print as "Rs.".
const BRAND = "#1a44d6";
const INK = "#0f172a";
const MUTED = "#64748b";
const RULE = "#e2e8f0";
const LEFT = 50;
const RIGHT = 545;
const WIDTH = RIGHT - LEFT;

const STATUS_LABEL = {
  placed: "Placed",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

const rupees = (value) => `Rs. ${Number(value || 0).toLocaleString("en-IN")}`;

const amountDue = (order) => order.amountDue ?? dueAfterDiscount(order);

const formatDate = (value) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const paymentLine = (order) => {
  const refunded = Number(order.refundedAmount || 0);
  const fullRefund =
    order.paymentStatus === "refunded" || (order.total > 0 && refunded >= order.total);
  if (order.paymentMethod === "razorpay" || order.paymentMethod === "wallet") {
    const ref = order.razorpayPaymentId ? ` (${order.razorpayPaymentId})` : "";
    const paidLabel =
      order.paymentMethod === "wallet" ? "Paid from wallet" : `Paid online via Razorpay${ref}`;
    if (fullRefund) {
      return [
        "Payment",
        `${paidLabel} ${rupees(order.total)}; ${rupees(refunded || order.total)} refunded to wallet.`,
      ];
    }
    if (order.status === "cancelled" || order.status === "returned") {
      return [
        "Payment",
        refunded > 0
          ? `${paidLabel}; ${rupees(refunded)} refunded to wallet.`
          : `${paidLabel}; refund pending.`,
      ];
    }
    if (refunded > 0) {
      return [
        "Payment",
        `${paidLabel} ${rupees(order.total)}; ${rupees(refunded)} refunded to wallet.`,
      ];
    }
    return ["Payment", `${paidLabel} ${rupees(order.total)}`];
  }
  if (order.status === "cancelled") return ["Payment", "No payment was taken for this order."];
  if (order.status === "returned") return ["Payment", "Refund arranged by support after inspection."];
  if (order.status === "delivered") return ["Payment", `Collected on delivery ${rupees(amountDue(order))}`];
  return ["Payment", `Cash on delivery ${rupees(amountDue(order))}`];
};

const drawHeader = (doc, order) => {
  doc.font("Helvetica-Bold").fontSize(22).fillColor(BRAND).text("Samverse", LEFT, 50);
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(MUTED)
    .text("Phones, tablets, watches and earbuds", LEFT, 78, { width: 240 });

  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor(MUTED)
    .text("INVOICE", LEFT, 50, { width: WIDTH, align: "right" });
  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor(INK)
    .text(order.orderRef, LEFT, 64, { width: WIDTH, align: "right" });
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(MUTED)
    .text(`Order date ${formatDate(order.createdAt)}`, LEFT, 84, { width: WIDTH, align: "right" });

  doc.moveTo(LEFT, 108).lineTo(RIGHT, 108).strokeColor(RULE).lineWidth(1).stroke();

  const [payLabel, payValue] = paymentLine(order);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(MUTED).text("BILLED TO", LEFT, 124);
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(INK)
    .text(order.address?.name || "Customer", LEFT, 138, { width: 230 });
  const street = order.address?.address || "";
  const place =
    [order.address?.city, order.address?.state, order.address?.pin].filter(Boolean).join(", ") ||
    "Address not recorded";
  doc.font("Helvetica").fontSize(9).fillColor(MUTED);
  let addressY = 152;
  if (street) {
    doc.text(street, LEFT, addressY, { width: 230 });
    addressY += doc.heightOfString(street, { width: 230 }) + 2;
  }
  doc.text(place, LEFT, addressY, { width: 230 });
  addressY += 13;
  if (order.address?.phone) {
    doc.text(order.address.phone, LEFT, addressY, { width: 230 });
    addressY += 13;
  }

  doc.font("Helvetica-Bold").fontSize(8).fillColor(MUTED).text("STATUS", 330, 124);
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(INK)
    .text(STATUS_LABEL[order.status] || order.status, 330, 138);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(MUTED).text(payLabel.toUpperCase(), 330, 160);
  doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(payValue, 330, 174, { width: 215 });

  // The table starts below the longest column: a two-line street must not
  // collide with the item rows.
  return Math.max(210, addressY + 10);
};

const drawTableHead = (doc, y) => {
  doc.rect(LEFT, y, WIDTH, 22).fill("#f1f5f9");
  doc.font("Helvetica-Bold").fontSize(8).fillColor(MUTED);
  doc.text("ITEM", LEFT + 10, y + 7, { width: 290 });
  doc.text("QTY", 360, y + 7, { width: 40, align: "right" });
  doc.text("PRICE", 410, y + 7, { width: 65, align: "right" });
  doc.text("AMOUNT", 480, y + 7, { width: 55, align: "right" });
  return y + 32;
};

const drawItems = (doc, order, startY = 210) => {
  let y = drawTableHead(doc, startY);

  for (const line of order.items) {
    if (y > 700) {
      doc.addPage();
      y = drawTableHead(doc, 60);
    }

    const cancelled = line.status === "cancelled";
    const returned = line.status === "returned";
    const label = cancelled ? " (cancelled)" : returned ? " (returned)" : "";

    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor(cancelled ? MUTED : INK)
      .text(`${line.name}${label}`, LEFT + 10, y, { width: 290 });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(cancelled ? MUTED : INK)
      .text(String(line.quantity), 360, y, { width: 40, align: "right" });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(cancelled ? MUTED : INK)
      .text(rupees(line.price), 410, y, { width: 65, align: "right" });
    const amountText = rupees(line.lineTotal);
    doc
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor(cancelled ? MUTED : INK)
      .text(amountText, 480, y, { width: 55, align: "right" });

    // Cancelled money never reaches the total, so that row is struck out. A
    // returned row stays on the bill: the order was paid on delivery and the
    // refund is a separate transaction.
    if (cancelled) {
      const width = doc.widthOfString(amountText);
      doc.moveTo(535 - width, y + 6.5).lineTo(535, y + 6.5).strokeColor(MUTED).lineWidth(0.75).stroke();
    }

    y += 15;
    if (line.variantLabel) {
      doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(line.variantLabel, LEFT + 10, y, { width: 290 });
      y += 12;
    }
    y += 10;
    doc.moveTo(LEFT, y - 6).lineTo(RIGHT, y - 6).strokeColor("#f1f5f9").lineWidth(1).stroke();
  }

  return y + 6;
};

const drawTotals = (doc, order, y) => {
  if (y > 620) {
    doc.addPage();
    y = 60;
  }

  const remainingSubtotal = order.activeSubtotal ?? activeSubtotal(order.items || []);
  const due = amountDue(order);
  const rows = [["Subtotal", order.subtotal]];
  if (order.subtotal > remainingSubtotal) {
    rows.push(["Cancelled items", -(order.subtotal - remainingSubtotal)]);
  }
  // The coupon discount follows the remaining lines, prorated like amountDue,
  // so every printed row reconciles to the total.
  const appliedDiscount = Math.max(remainingSubtotal - due, 0);
  const discounts = order.discounts || [];
  if (discounts.length) {
    let allocated = 0;
    discounts.forEach((discount, index) => {
      const share =
        index === discounts.length - 1
          ? appliedDiscount - allocated
          : order.totalDiscount > 0
            ? Math.round((appliedDiscount * discount.discount) / order.totalDiscount)
            : 0;
      allocated += share;
      if (share > 0) rows.push([`Coupon ${discount.code}`, -share]);
    });
  } else if (appliedDiscount > 0) {
    rows.push(["Discount", -appliedDiscount]);
  }
  rows.push(["Delivery", 0]);

  for (const [label, value] of rows) {
    doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(label, 330, y, { width: 130, align: "right" });
    const printed = value === 0 ? "Free" : `${value < 0 ? "-" : ""}${rupees(Math.abs(value))}`;
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(value < 0 ? "#047857" : INK)
      .text(printed, 470, y, { width: 65, align: "right" });
    y += 16;
  }

  y += 4;
  doc.moveTo(330, y).lineTo(RIGHT, y).strokeColor(RULE).lineWidth(1).stroke();
  y += 10;
  doc.font("Helvetica-Bold").fontSize(11).fillColor(INK).text("Total", 330, y, { width: 130, align: "right" });
  doc.font("Helvetica-Bold").fontSize(11).fillColor(INK).text(rupees(due), 470, y, { width: 65, align: "right" });

  if (order.items.some((line) => line.status === "returned")) {
    y += 18;
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(MUTED)
      .text("Returned items were refunded separately.", 330, y, { width: 215 });
  }

  return y + 30;
};

const drawFooter = (doc) => {
  const y = 760;
  doc.moveTo(LEFT, y - 12).lineTo(RIGHT, y - 12).strokeColor(RULE).lineWidth(1).stroke();
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(MUTED)
    .text("Questions about this order? support@samverse.in  |  +91 98765 43210", LEFT, y, { width: WIDTH });
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(MUTED)
    .text("This is a computer-generated invoice and needs no signature.", LEFT, y + 12, { width: WIDTH });
};

const buildInvoice = (order) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 50,
      info: { Title: `Invoice ${order.orderRef}`, Author: "Samverse" },
    });

    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const headerBottom = drawHeader(doc, order);
    const afterItems = drawItems(doc, order, headerBottom);
    drawTotals(doc, order, afterItems);
    drawFooter(doc);

    doc.end();
  });

module.exports = { buildInvoice };
