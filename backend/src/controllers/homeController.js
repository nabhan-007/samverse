const homeService = require("../services/homeService");
const messages = require("../constants/messages");

const get = async (req, res, next) => {
  try {
    res.json({ success: true, ...(await homeService.read()) });
  } catch (err) {
    next(err);
  }
};

const save = async (req, res, next) => {
  try {
    const data = await homeService.save(req.body || {});
    res.json({ success: true, message: messages.home.saved, ...data });
  } catch (err) {
    next(err);
  }
};

module.exports = { get, save };
