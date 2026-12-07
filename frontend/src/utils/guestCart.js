import api from "../api/axios";

const KEY = "cartSessionId";

// The session id identifies a server-side guest cart; items live in MongoDB.
export const getSessionId = () => {
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(KEY, id);
  }
  return id;
};

const config = () => ({ headers: { "x-cart-session": getSessionId() } });

export const getGuestCart = async () => {
  try {
    const { data } = await api.get("/cart", config());
    return (data.data.items || []).map((item) => ({
      product: item.productId,
      quantity: item.quantity,
    }));
  } catch {
    return [];
  }
};

export const addGuestItem = async (product) => {
  const { data } = await api.post(`/cart/${product._id}`, { quantity: 1 }, config());
  return data.data.items || [];
};

export const setGuestQuantity = async (productId, quantity) => {
  const { data } = await api.patch(`/cart/${productId}`, { quantity }, config());
  return data.data.items || [];
};

export const removeGuestItem = async (productId) => {
  const { data } = await api.delete(`/cart/${productId}`, config());
  return data.data.items || [];
};

export const clearGuestCart = () => localStorage.removeItem(KEY);

export const guestCartCount = async () =>
  (await getGuestCart()).reduce((sum, item) => sum + item.quantity, 0);
