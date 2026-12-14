const authService = require("../services/authService");
const adminService = require("../services/adminService");
const tokenService = require("../services/tokenService");
const cookies = require("../utils/authCookies");

const login = async (req, res, next) => {
  try {
    const result = await authService.login(req.body);
    if (result.user.role !== "admin") {
      // Login already stored a refresh token; a 403 must not leave it live
      // for 30 days with no cookie pointing at it.
      await tokenService.revoke(result.refreshToken);
      return res
        .status(403)
        .json({ success: false, message: "Admin access only" });
    }
    // Admins get their own cookie, so a shopper session in the same browser
    // keeps working.
    const { refreshToken, ...data } = result;
    cookies.setRefresh(res, "admin", refreshToken);
    res.json({ success: true, message: "Admin login success", ...data });
  } catch (err) {
    next(err);
  }
};

const listUsers = async (req, res, next) => {
  try {
    const data = await adminService.listUsers(req.query);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

const getUser = async (req, res, next) => {
  try {
    const data = await adminService.getUser(req.params.id);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

const updateUser = async (req, res, next) => {
  try {
    const user = await adminService.updateUser(req.params.id, req.body);
    res.json({ success: true, message: "User updated", user });
  } catch (err) {
    next(err);
  }
};

const blockUser = async (req, res, next) => {
  try {
    const data = await adminService.setBlocked(req.params.id, true);
    res.json({ success: true, message: "User blocked", data });
  } catch (err) {
    next(err);
  }
};

const unblockUser = async (req, res, next) => {
  try {
    const data = await adminService.setBlocked(req.params.id, false);
    res.json({ success: true, message: "User unblocked", data });
  } catch (err) {
    next(err);
  }
};

const deleteUser = async (req, res, next) => {
  try {
    const data = await adminService.deleteUser(req.params.id);
    res.json({ success: true, message: "User deleted", data });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  login,
  listUsers,
  getUser,
  updateUser,
  blockUser,
  unblockUser,
  deleteUser,
};
