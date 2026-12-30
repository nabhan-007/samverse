const offerService = require("../services/offerService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  list: send((req) => offerService.list(req.query)),
  create: send((req) => offerService.create(req.body, req.user.id)),
  update: send((req) => offerService.update(req.params.id, req.body)),
  toggle: send((req) => offerService.toggle(req.params.id)),
  remove: send((req) => offerService.remove(req.params.id)),
};
