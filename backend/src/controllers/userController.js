const userService = require("../services/userService");
const pinService = require("../services/pinService");
const cookies = require("../utils/authCookies");
const { CREATED } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const ok = (res, data, message) =>
  res.json({ success: true, ...(message ? { message } : {}), data });

const getProfile = async (req, res, next) => {
  try {
    ok(res, await userService.getProfile(req.user.id));
  } catch (err) {
    next(err);
  }
};

const updateProfile = async (req, res, next) => {
  try {
    const { name, phone } = req.body;
    ok(
      res,
      await userService.updateProfile(req.user.id, { name, phone }),
      messages.user.profileUpdated,
    );
  } catch (err) {
    next(err);
  }
};

const updateAvatar = async (req, res, next) => {
  try {
    ok(res, await userService.updateAvatar(req.user.id, req.file), messages.user.photoUpdated);
  } catch (err) {
    next(err);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const token = await userService.changePassword(req.user.id, {
      ...req.body,
      refreshToken: cookies.readRefresh(req, "user"),
    });
    res.json({ success: true, message: messages.auth.passwordUpdated, token });
  } catch (err) {
    next(err);
  }
};

const requestEmailChange = async (req, res, next) => {
  try {
    const data = await userService.requestEmailChange(req.user.id, req.body);
    res.json({ success: true, message: messages.user.codeSentToNewEmail, data });
  } catch (err) {
    next(err);
  }
};

const confirmEmailChange = async (req, res, next) => {
  try {
    ok(
      res,
      await userService.confirmEmailChange(req.user.id, {
        ...req.body,
        refreshToken: cookies.readRefresh(req, "user"),
      }),
      messages.user.emailUpdated,
    );
  } catch (err) {
    next(err);
  }
};

const listAddresses = async (req, res, next) => {
  try {
    ok(res, await userService.listAddresses(req.user.id));
  } catch (err) {
    next(err);
  }
};

const createAddress = async (req, res, next) => {
  try {
    res
      .status(CREATED)
      .json({
        success: true,
        message: messages.user.addressAdded,
        data: await userService.createAddress(req.user.id, req.body),
      });
  } catch (err) {
    next(err);
  }
};

const updateAddress = async (req, res, next) => {
  try {
    ok(
      res,
      await userService.updateAddress(req.user.id, req.params.id, req.body),
      messages.user.addressUpdated,
    );
  } catch (err) {
    next(err);
  }
};

const lookupPin = async (req, res, next) => {
  try {
    ok(res, await pinService.lookupPin(req.params.pin));
  } catch (err) {
    next(err);
  }
};

const deleteAddress = async (req, res, next) => {
  try {
    await userService.deleteAddress(req.user.id, req.params.id);
    res.json({ success: true, message: messages.user.addressRemoved });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getProfile,
  updateProfile,
  updateAvatar,
  changePassword,
  requestEmailChange,
  confirmEmailChange,
  listAddresses,
  createAddress,
  updateAddress,
  lookupPin,
  deleteAddress,
};
