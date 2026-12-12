const orderService = require("../services/orderService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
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
};
