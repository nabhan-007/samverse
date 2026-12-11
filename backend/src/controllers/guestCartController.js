const cartService = require("../services/cartService");

const send = (fn) => async (req, res, next) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (err) {
    next(err);
  }
};

const session = (req) => req.header("x-cart-session");
const variantOf = (req) => req.query.variantId || req.body?.variantId;

module.exports = {
  getCart: send((req) => cartService.getCart(null, session(req))),
  addToCart: send((req) =>
    cartService.addToCart(null, req.params.id, req.body.quantity, session(req), variantOf(req)),
  ),
  setQuantity: send((req) =>
    cartService.setQuantity(null, req.params.id, req.body.quantity, session(req), variantOf(req)),
  ),
  removeFromCart: send((req) =>
    cartService.removeFromCart(null, req.params.id, session(req), variantOf(req)),
  ),
};
