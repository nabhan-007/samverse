const { BAD_REQUEST } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const validate = (validator) => (req, res, next) => {
  // Express 4 leaves req.body undefined without a JSON content type.
  const errors = validator(req.body || {});
  if (Object.keys(errors).length > 0) {
    return res
      .status(BAD_REQUEST)
      .json({ success: false, message: messages.common.validationFailed, errors });
  }
  next();
};

module.exports = validate;
