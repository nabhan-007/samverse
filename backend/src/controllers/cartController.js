const cartService = require("../services/cartService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const variantOf = (req) => req.query.variantId || req.body?.variantId;

module.exports = {
  getCart: send((req) => cartService.getCart(req.user.id)),
  addToCart: send((req) =>
    cartService.addToCart(req.user.id, req.params.id, req.body.quantity, undefined, variantOf(req)),
  ),
  setQuantity: send((req) =>
    cartService.setQuantity(req.user.id, req.params.id, req.body.quantity, undefined, variantOf(req)),
  ),
  removeFromCart: send((req) =>
    cartService.removeFromCart(req.user.id, req.params.id, undefined, variantOf(req)),
  ),
  mergeGuestCart: send((req) =>
    cartService.mergeGuestCart(req.user.id, req.body.items, req.body.sessionId),
  ),
  getWishlist: send((req) => cartService.getWishlist(req.user.id)),
  toggleWishlist: send((req) =>
    cartService.toggleWishlist(req.user.id, req.params.id),
  ),
  removeFromWishlist: send((req) =>
    cartService.removeFromWishlist(req.user.id, req.params.id),
  ),
};
