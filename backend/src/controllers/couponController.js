const couponService = require("../services/couponService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  adminList: send((req) => couponService.listForAdmin(req.query)),
  live: send(() => couponService.listLive()),
  create: send((req) => couponService.create(req.body, req.user.id)),
  update: send((req) => couponService.update(req.params.id, req.body)),
  toggle: send((req) => couponService.toggle(req.params.id)),
  quote: send((req) => couponService.quote(req.user.id, req.body)),
  applicable: send((req) => couponService.listApplicable(req.user.id, req.body)),
  checkout: send((req) => couponService.checkout(req.user.id, req.body)),
  orderByRef: send((req) => couponService.getOrderByRef(req.user.id, req.params.orderRef)),
};
