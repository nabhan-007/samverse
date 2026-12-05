const reviewService = require("../services/reviewService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  publicList: send((req) => reviewService.listForProduct(req.params.id)),
  create: send((req) =>
    reviewService.create(req.user.id, { ...req.body, productId: req.params.id }),
  ),
  adminList: send((req) => reviewService.listForAdmin(req.query)),
  approve: send((req) => reviewService.moderate(req.params.id, "approved")),
  reject: send((req) => reviewService.moderate(req.params.id, "rejected")),
};
