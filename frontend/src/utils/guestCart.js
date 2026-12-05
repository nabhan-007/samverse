const KEY = "guestCart";

// Shape matches User.cart so the login merge is a straight append later.
export const getGuestCart = () => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

export const addGuestItem = (product) => {
  const items = getGuestCart();
  const found = items.find((item) => item.product === product._id);
  if (found) found.quantity += 1;
  else items.push({ product: product._id, quantity: 1 });
  localStorage.setItem(KEY, JSON.stringify(items));
  return items;
};

export const clearGuestCart = () => localStorage.removeItem(KEY);

export const guestCartCount = () =>
  getGuestCart().reduce((sum, item) => sum + item.quantity, 0);
