const jwt = require("jsonwebtoken");
const User = require("../models/userModel");
const { FORBIDDEN, UNAUTHORIZED } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const protect = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token)
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.notAuthorised });

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.id).select("-passwordHash");
    if (!user)
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.userNoLongerExists });
    if (user.isBlocked)
      return res.status(FORBIDDEN).json({
        success: false,
        message: messages.auth.accountBlocked,
        code: "ACCOUNT_BLOCKED",
      });

    req.user = user;
    next();
  } catch (err) {
    if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError")
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.invalidToken });

    next(err); // database or other failure: keep it a 500, not a silent logout
  }
};

module.exports = protect;
