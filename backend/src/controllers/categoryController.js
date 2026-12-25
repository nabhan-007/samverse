const categoryService = require("../services/categoryService");
const { CREATED } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const list = async (req, res, next) => {
  try {
    res.json({ success: true, ...(await categoryService.listCategories(req.query)) });
  } catch (err) {
    next(err);
  }
};

const create = async (req, res, next) => {
  try {
    const category = await categoryService.createCategory(req.body);
    res.status(CREATED).json({ success: true, message: messages.category.created, category });
  } catch (err) {
    next(err);
  }
};

const update = async (req, res, next) => {
  try {
    const category = await categoryService.updateCategory(req.params.id, req.body);
    res.json({ success: true, message: messages.category.updated, category });
  } catch (err) {
    next(err);
  }
};

const remove = async (req, res, next) => {
  try {
    const category = await categoryService.deleteCategory(req.params.id);
    res.json({ success: true, message: messages.category.deleted, category });
  } catch (err) {
    next(err);
  }
};

const restore = async (req, res, next) => {
  try {
    const category = await categoryService.restoreCategory(req.params.id);
    res.json({ success: true, message: messages.category.restored, category });
  } catch (err) {
    next(err);
  }
};

const setStatus = async (req, res, next) => {
  try {
    const category = await categoryService.setCategoryStatus(req.params.id, req.body?.status);
    res.json({ success: true, message: messages.category.statusUpdated, category });
  } catch (err) {
    next(err);
  }
};

module.exports = { list, create, update, remove, restore, setStatus };
