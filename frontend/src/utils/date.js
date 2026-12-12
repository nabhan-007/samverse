const dayMonthYear = (value, padded) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: padded ? "2-digit" : "numeric",
    month: "short",
    year: "numeric",
  });

export const formatDate = (value) => dayMonthYear(value, false);
export const formatDatePadded = (value) => dayMonthYear(value, true);

export const formatDateTime = (value) =>
  new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
