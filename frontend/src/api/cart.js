import api from "./axios";
import { clearGuestCart, getGuestCart, getSessionId } from "../utils/guestCart";
import { toast } from "../utils/toast";

export const getCart = () => api.get("/user/cart").then((r) => r.data.data);
export const addToCart = (id, quantity = 1, variantId) =>
  api.post(`/user/cart/${id}`, { quantity, variantId }).then((r) => r.data.data);
export const setQuantity = (id, quantity, variantId) =>
  api.patch(`/user/cart/${id}`, { quantity, variantId }).then((r) => r.data.data);
export const removeFromCart = (id, variantId) =>
  api.delete(`/user/cart/${id}`, { params: { variantId } }).then((r) => r.data.data);

export const quoteCoupons = (codes, addressId) =>
  api.post("/user/coupons/quote", { codes, addressId }).then((r) => r.data.data);
export const checkout = (codes, addressId, paymentMethod = "cod") =>
  api.post("/user/checkout", { codes, addressId, paymentMethod }).then((r) => r.data.data);
export const createPaymentOrder = (codes, addressId) =>
  api.post("/user/payments/razorpay/order", { codes, addressId }).then((r) => r.data.data);
export const verifyPayment = (payload) =>
  api.post("/user/payments/razorpay/verify", payload).then((r) => r.data.data);
export const cancelPayment = (attemptRef, reason) =>
  api.post("/user/payments/razorpay/cancel", { attemptRef, reason }).then((r) => r.data.data);
export const getPaymentAttempt = (attemptRef) =>
  api
    .get(`/user/payments/razorpay/attempts/${attemptRef}`)
    .then((r) => r.data.data);
export const getWallet = () => api.get("/user/wallet").then((r) => r.data.data);
export const payWithWallet = (codes, addressId) =>
  api
    .post("/user/payments/wallet/pay", { codes, addressId })
    .then((r) => r.data.data);
export const getOrderByRef = (orderRef) =>
  api.get(`/user/orders/${orderRef}`).then((r) => r.data.data);
export const cancelOrderItems = (orderRef, itemIndexes, reason = "") =>
  api.post(`/user/orders/${orderRef}/cancel`, { itemIndexes, reason }).then((r) => r.data.data);
export const requestReturn = (orderRef, itemIndexes, reason) =>
  api.post(`/user/orders/${orderRef}/return`, { itemIndexes, reason }).then((r) => r.data.data);
export const getInvoice = (orderRef) =>
  api.get(`/user/orders/${orderRef}/invoice`, { responseType: "blob" }).then((r) => r.data);
export const listOrders = ({ search = "", status = "", page = 1, limit = 10 } = {}) =>
  api.get("/user/orders", { params: { search, status, page, limit } }).then((r) => r.data.data);
export const listApplicableCoupons = (addressId, codes = []) =>
  api.post("/user/coupons/applicable", { addressId, codes }).then((r) => r.data.data);

export const getWishlist = () =>
  api.get("/user/wishlist").then((r) => r.data.data);
export const toggleWishlist = (id) =>
  api.post(`/user/wishlist/${id}`).then((r) => r.data.data);
export const removeFromWishlist = (id) =>
  api.delete(`/user/wishlist/${id}`).then((r) => r.data.data);

// Called after a successful login: copy the server-side guest cart into the
// user's cart, then drop the guest session only once the server cart is empty.
export const mergeGuestCart = async () => {
  const sessionId = getSessionId();
  try {
    const items = await getGuestCart();
    if (items.length === 0) return null;
    const { data } = await api.post("/user/cart/merge", { items, sessionId });
    const merged = data.data;
    let serverNowEmpty = merged?.guestRemaining === 0;
    if (merged?.guestRemaining === undefined) {
      // Older servers omit guestRemaining; check the guest cart directly.
      try {
        serverNowEmpty = (await getGuestCart()).length === 0;
      } catch {
        serverNowEmpty = false;
      }
    }
    if (serverNowEmpty) clearGuestCart();
    // The server reports items it could not add; say so instead of letting
    // them disappear without a word.
    if (merged?.skipped?.length)
      toast(`${merged.skipped.length} guest cart item(s) could not be added. ${merged.skipped[0].reason}`);
    return merged;
  } catch {
    // The items stay in localStorage; say so rather than showing an empty cart
    // with no explanation.
    toast("Signed in, but your guest cart could not be merged. Your guest items are saved; sign out and sign in again to retry the merge.");
    return null;
  }
};
