const jwt = require("jsonwebtoken");
const User = require("../models/userModel");

const protect = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token)
      return res
        .status(401)
        .json({ success: false, message: "Not authorised" });

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.id).select("-passwordHash");
    if (!user)
      return res
        .status(401)
        .json({ success: false, message: "User no longer exists" });
    if (user.isBlocked)
      return res
        .status(403)
        .json({ success: false, message: "Account blocked" });

    req.user = user;
    next();
  } catch (err) {
    if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError")
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired token" });

    next(err); // database or other failure: keep it a 500, not a silent logout
  }
};

module.exports = protect;
