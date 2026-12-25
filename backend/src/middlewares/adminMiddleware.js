const { FORBIDDEN } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res
      .status(FORBIDDEN)
      .json({ success: false, message: messages.admin.accessOnly });
  }
  next();
};

module.exports = adminOnly;
