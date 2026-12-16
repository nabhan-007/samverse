const productService = require("../services/productService");

const list = async (req, res, next) => {
  try {
    res.json({ success: true, ...(await productService.listProducts(req.query)) });
  } catch (err) {
    next(err);
  }
};

const get = async (req, res, next) => {
  try {
    res.json({ success: true, product: await productService.getProduct(req.params.id) });
  } catch (err) {
    next(err);
  }
};

const create = async (req, res, next) => {
  try {
    const product = await productService.createProduct(req.body, req.files);
    res.status(201).json({ success: true, message: "Product created", product });
  } catch (err) {
    next(err);
  }
};

const update = async (req, res, next) => {
  try {
    const product = await productService.updateProduct(req.params.id, req.body, req.files);
    res.json({ success: true, message: "Product updated", product });
  } catch (err) {
    next(err);
  }
};

const remove = async (req, res, next) => {
  try {
    const product = await productService.deleteProduct(req.params.id);
    res.json({ success: true, message: "Product deleted", product });
  } catch (err) {
    next(err);
  }
};

const restore = async (req, res, next) => {
  try {
    const product = await productService.restoreProduct(req.params.id);
    res.json({ success: true, message: "Product restored", product });
  } catch (err) {
    next(err);
  }
};

const setStatus = async (req, res, next) => {
  try {
    const product = await productService.setStatus(req.params.id, req.body?.status);
    res.json({ success: true, message: "Product status updated", product });
  } catch (err) {
    next(err);
  }
};

const setStock = async (req, res, next) => {
  try {
    const product = await productService.setStock(req.params.id, req.body?.stock);
    res.json({ success: true, message: "Stock updated", product });
  } catch (err) {
    next(err);
  }
};

const setVariantStock = async (req, res, next) => {
  try {
    const product = await productService.setVariantStock(
      req.params.id,
      req.params.variantId,
      req.body?.stock,
    );
    res.json({ success: true, message: "Option stock updated", product });
  } catch (err) {
    next(err);
  }
};

const variants = async (req, res, next) => {
  try {
    const list = await productService.replaceVariants(req.params.id, req.body?.variants);
    res.json({ success: true, message: "Product options updated", variants: list });
  } catch (err) {
    next(err);
  }
};

const variantImages = async (req, res, next) => {
  try {
    const list = await productService.addVariantImages(
      req.params.id,
      req.params.variantId,
      req.files,
    );
    res.json({ success: true, message: "Option images updated", variants: list });
  } catch (err) {
    next(err);
  }
};

const removeVariantImage = async (req, res, next) => {
  try {
    const list = await productService.removeVariantImage(
      req.params.id,
      req.params.variantId,
      req.body?.publicId,
    );
    res.json({ success: true, message: "Option image removed", variants: list });
  } catch (err) {
    next(err);
  }
};

module.exports = { list, get, create, update, remove, restore, setStatus, setStock, setVariantStock, variants, variantImages, removeVariantImage };
