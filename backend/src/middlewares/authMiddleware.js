const jwt = require("jsonwebtoken");
const User = require("../models/userModel");
const RevokedToken = require("../models/revokedTokenModel");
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
    if (
      typeof payload.jti !== "string" ||
      !payload.jti.trim() ||
      !Number.isInteger(payload.tv)
    )
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.invalidToken });
    const user = await User.findById(payload.id).select("-passwordHash");
    if (!user)
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.userNoLongerExists });
    // Revocation checks come before the block check so a stale or logged-out
    // token cannot learn whether the account is blocked.
    if (payload.tv !== (user.tokenVersion ?? 0))
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.invalidToken });
    if (await RevokedToken.exists({ jti: payload.jti }))
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.invalidToken });
    if (user.isBlocked)
      return res.status(FORBIDDEN).json({
        success: false,
        message: messages.auth.accountBlocked,
        code: "ACCOUNT_BLOCKED",
      });

    req.user = user;
    req.auth = { jti: payload.jti, exp: payload.exp };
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
