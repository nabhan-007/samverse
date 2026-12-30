const paymentService = require("../services/paymentService");
const walletService = require("../services/walletService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createOrder: send((req) => paymentService.createOrder(req.user.id, req.body)),
  verify: send((req) => paymentService.verifyPayment(req.user.id, req.body)),
  cancel: send((req) => paymentService.abandon(req.user.id, req.body)),
  attempt: send((req) => paymentService.getAttempt(req.user.id, req.params.attemptRef)),
  wallet: send((req) => walletService.summary(req.user.id)),
  walletPay: send((req) => paymentService.payWithWallet(req.user.id, req.body)),
};
