const messages = require("../constants/messages");

const validateReview = ({ rating, title, body } = {}) => {
  const errors = {};

  const score = Number(rating);
  if (!Number.isInteger(score) || score < 1 || score > 5)
    errors.rating = messages.validation.ratingInvalid;

  if (!body || String(body).trim().length < 10)
    errors.body = messages.validation.reviewBodyMin;
  else if (String(body).trim().length > 1000)
    errors.body = messages.validation.reviewBodyMax;

  if (title && String(title).trim().length > 80)
    errors.title = messages.validation.reviewTitleMax;

  return errors;
};

module.exports = { validateReview };
