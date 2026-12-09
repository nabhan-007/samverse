const errorHandler = (err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || "Server error";

  if (err.code === "LIMIT_FILE_SIZE") {
    status = 400;
    message = "Image must be under 2MB";
  }

  if (err.code === "LIMIT_UNEXPECTED_FILE") {
    status = 400;
    message = "Use the images field, at most 10 files";
  }

  if (err.code === 11000) {
    status = 409;
    message = "That value is already taken";
  }

  if (err.name === "CastError") {
    status = 400;
    message = "Invalid id";
  }

  if (err.name === "ValidationError") {
    status = 400;
    message = Object.values(err.errors)[0].message;
  }

  if (status === 500) console.error(err);

  const body = { success: false, message };
  if (err.code === "PRODUCT_UNAVAILABLE") body.code = err.code;
  res.status(status).json(body);
};

module.exports = errorHandler;
