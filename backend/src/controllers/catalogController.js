const catalogService = require("../services/catalogService");

const list = async (req, res, next) => {
  try {
    const data = await catalogService.listProducts(req.query);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

const home = async (req, res, next) => {
  try {
    res.json({ success: true, ...(await catalogService.listHome()) });
  } catch (err) {
    next(err);
  }
};

const detail = async (req, res, next) => {
  try {
    res.json({ success: true, ...(await catalogService.getProduct(req.params.id)) });
  } catch (err) {
    next(err);
  }
};

module.exports = { list, detail, home };
