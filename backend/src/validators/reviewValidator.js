const validateReview = ({ rating, title, body } = {}) => {
  const errors = {};

  const score = Number(rating);
  if (!Number.isInteger(score) || score < 1 || score > 5)
    errors.rating = "Choose a rating from 1 to 5";

  if (!body || String(body).trim().length < 10)
    errors.body = "Write at least 10 characters";
  else if (String(body).trim().length > 1000)
    errors.body = "Keep the review under 1000 characters";

  if (title && String(title).trim().length > 80)
    errors.title = "Title must be at most 80 characters";

  return errors;
};

module.exports = { validateReview };
