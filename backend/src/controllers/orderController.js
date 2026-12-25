const orderService = require("../services/orderService");
const { buildInvoice } = require("../utils/invoice");
const messages = require("../constants/messages");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const invoice = async (req, res, next) => {
  try {
    const order = await orderService.getOrderByRef(req.user.id, req.params.orderRef);
    const pdf = await buildInvoice(order);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", pdf.length);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="samverse-invoice-${order.orderRef}.pdf"`,
    );
    res.end(pdf);
  } catch (err) {
    next(err);
  }
};

const adminList = async (req, res, next) => {
  try {
    const data = await orderService.listAllOrders(req.query);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

const adminByRef = async (req, res, next) => {
  try {
    const data = await orderService.adminOrderDetail(req.params.orderRef);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const adminStatus = async (req, res, next) => {
  try {
    const data = await orderService.setStatus(
      req.params.orderRef,
      req.body?.status,
      req.user.id,
      req.body?.reason,
    );
    res.json({ success: true, message: messages.order.statusUpdated, data });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  list: send((req) => orderService.listOrders(req.user.id, req.query)),
  byRef: send((req) => orderService.getOrderByRef(req.user.id, req.params.orderRef)),
  cancel: send((req) => orderService.cancelItems(req.user.id, req.params.orderRef, req.body)),
  requestReturn: send((req) => orderService.requestReturn(req.user.id, req.params.orderRef, req.body)),
  review: send((req) => orderService.reviewReturn(req.params.orderRef, req.body, req.user.id)),
  invoice,
  adminList,
  adminByRef,
  adminStatus,
};
