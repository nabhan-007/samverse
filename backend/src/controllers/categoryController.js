const categoryService = require("../services/categoryService");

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
    res.status(201).json({ success: true, message: "Category created", category });
  } catch (err) {
    next(err);
  }
};

const update = async (req, res, next) => {
  try {
    const category = await categoryService.updateCategory(req.params.id, req.body);
    res.json({ success: true, message: "Category updated", category });
  } catch (err) {
    next(err);
  }
};

const remove = async (req, res, next) => {
  try {
    const category = await categoryService.deleteCategory(req.params.id);
    res.json({ success: true, message: "Category deleted", category });
  } catch (err) {
    next(err);
  }
};

const restore = async (req, res, next) => {
  try {
    const category = await categoryService.restoreCategory(req.params.id);
    res.json({ success: true, message: "Category restored", category });
  } catch (err) {
    next(err);
  }
};

const setStatus = async (req, res, next) => {
  try {
    const category = await categoryService.setCategoryStatus(req.params.id, req.body?.status);
    res.json({ success: true, message: "Category status updated", category });
  } catch (err) {
    next(err);
  }
};

module.exports = { list, create, update, remove, restore, setStatus };
