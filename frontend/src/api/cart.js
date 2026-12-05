import api from "./axios";
import { clearGuestCart, getGuestCart } from "../utils/guestCart";

export const getCart = () => api.get("/user/cart").then((r) => r.data.data);
export const addToCart = (id, quantity = 1) =>
  api.post(`/user/cart/${id}`, { quantity }).then((r) => r.data.data);
export const setQuantity = (id, quantity) =>
  api.patch(`/user/cart/${id}`, { quantity }).then((r) => r.data.data);
export const removeFromCart = (id) =>
  api.delete(`/user/cart/${id}`).then((r) => r.data.data);

export const quoteCoupons = (codes, addressId) =>
  api.post("/user/coupons/quote", { codes, addressId }).then((r) => r.data.data);
export const checkout = (codes, addressId) =>
  api.post("/user/checkout", { codes, addressId }).then((r) => r.data.data);

export const getWishlist = () =>
  api.get("/user/wishlist").then((r) => r.data.data);
export const toggleWishlist = (id) =>
  api.post(`/user/wishlist/${id}`).then((r) => r.data.data);
export const removeFromWishlist = (id) =>
  api.delete(`/user/wishlist/${id}`).then((r) => r.data.data);

// Called after a successful login. The guest cart is a plain array of
// { product, quantity }, which is the same shape the server stores.
export const mergeGuestCart = () => {
  const items = getGuestCart();
  if (items.length === 0) return Promise.resolve(null);
  return api
    .post("/user/cart/merge", { items })
    .then((r) => {
      clearGuestCart();
      return r.data.data;
    })
    .catch(() => null);
};
