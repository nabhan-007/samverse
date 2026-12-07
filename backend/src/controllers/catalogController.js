const catalogService = require("../services/catalogService");

const list = async (req, res, next) => {
  try {
    const [data, categories] = await Promise.all([
      catalogService.listProducts(req.query),
      catalogService.listCategories(),
    ]);
    res.json({ success: true, ...data, categories });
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
