const {
  BAD_REQUEST,
  CONFLICT,
  INTERNAL_SERVER_ERROR,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const errorHandler = (err, req, res, next) => {
  let status = err.status || INTERNAL_SERVER_ERROR;
  let message = err.message || messages.common.serverError;

  if (err.code === "LIMIT_FILE_SIZE") {
    status = BAD_REQUEST;
    message = messages.common.imageTooLarge;
  }

  if (err.code === "LIMIT_UNEXPECTED_FILE") {
    status = BAD_REQUEST;
    message = messages.common.tooManyFiles;
  }

  if (err.code === 11000) {
    status = CONFLICT;
    message = messages.common.valueTaken;
  }

  if (err.name === "CastError") {
    status = BAD_REQUEST;
    message = messages.common.invalidId;
  }

  if (err.name === "ValidationError") {
    status = BAD_REQUEST;
    message = Object.values(err.errors)[0].message;
  }

  // A driver, stack or proxy text is never sent to a browser. The detail
  // stays in the server log.
  if (status >= INTERNAL_SERVER_ERROR && !err.expose) {
    console.error(err);
    message = messages.common.somethingWentWrong;
  }

  const body = { success: false, message };
  if (err.code === "PRODUCT_UNAVAILABLE" || err.code === "ACCOUNT_BLOCKED") body.code = err.code;
  res.status(status).json(body);
};

module.exports = errorHandler;
