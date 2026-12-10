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
      variantId: item.variantId || null,
      quantity: item.quantity,
    }));
  } catch {
    return [];
  }
};

export const addGuestItem = async (product, variantId) => {
  const { data } = await api.post(
    `/cart/${product._id}`,
    { quantity: 1, variantId },
    config(),
  );
  return data.data.items || [];
};

export const setGuestQuantity = async (productId, quantity, variantId) => {
  const { data } = await api.patch(
    `/cart/${productId}`,
    { quantity, variantId },
    config(),
  );
  return data.data.items || [];
};

export const removeGuestItem = async (productId, variantId) => {
  const { data } = await api.delete(`/cart/${productId}`, {
    ...config(),
    params: { variantId },
  });
  return data.data.items || [];
};

export const clearGuestCart = () => localStorage.removeItem(KEY);

export const guestCartCount = async () =>
  (await getGuestCart()).reduce((sum, item) => sum + item.quantity, 0);
