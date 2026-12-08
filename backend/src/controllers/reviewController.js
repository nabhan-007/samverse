const jwt = require("jsonwebtoken");
const reviewService = require("../services/reviewService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const optionalUserId = (req) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET).id || null;
  } catch {
    return null;
  }
};

module.exports = {
  publicList: send((req) => reviewService.listForProduct(req.params.id, optionalUserId(req))),
  create: send((req) =>
    reviewService.create(req.user.id, { ...req.body, productId: req.params.id, files: req.files || [] }),
  ),
  helpful: send((req) => reviewService.toggleHelpful(req.user.id, req.params.reviewId)),
  adminList: send((req) => reviewService.listForAdmin(req.query)),
  approve: send((req) => reviewService.moderate(req.params.id, "approved")),
  reject: send((req) => reviewService.moderate(req.params.id, "rejected")),
};
