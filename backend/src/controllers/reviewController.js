const jwt = require("jsonwebtoken");
const reviewService = require("../services/reviewService");
const { BAD_REQUEST } = require("../constants/httpStatus");
const messages = require("../constants/messages");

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
  create: send((req) => {
    const body = req.body || {};
    // Review photos come from the multipart upload middleware only; a JSON
    // body must not be able to attach arbitrary URLs or storage ids.
    if (Object.prototype.hasOwnProperty.call(body, "images")) {
      throw Object.assign(new Error(messages.review.imagesNotAllowed), {
        status: BAD_REQUEST,
      });
    }
    return reviewService.create(req.user.id, {
      productId: req.params.id,
      rating: body.rating,
      title: body.title,
      body: body.body,
      files: req.files || [],
    });
  }),
  helpful: send((req) => reviewService.toggleHelpful(req.user.id, req.params.reviewId)),
  adminList: send((req) => reviewService.listForAdmin(req.query)),
  approve: send((req) => reviewService.moderate(req.params.id, "approved")),
  reject: send((req) => reviewService.moderate(req.params.id, "rejected")),
};
