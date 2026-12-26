import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import useAuth from "../api/auth";
import {
  getCart as getUserCart,
  addToCart as addUserToCart,
  setQuantity as setUserQuantity,
  removeFromCart as removeUserFromCart,
  getWishlist,
  toggleWishlist as toggleWishlistApi,
} from "../api/cart";
import { getGuestCart, addGuestItem, setGuestQuantity, removeGuestItem } from "../utils/guestCart";

const ShopContext = createContext(null);

export function ShopProvider({ children }) {
  const user = useAuth();
  const [cartItems, setCartItems] = useState([]);
  const [wishlistIds, setWishlistIds] = useState([]);

  const refreshCart = useCallback(async () => {
    try {
      if (user) {
        const data = await getUserCart();
        setCartItems(
          (data.items || []).map((i) => ({
            productId: String(i.productId),
            variantId: i.variantId ? String(i.variantId) : null,
            quantity: i.quantity,
          })),
        );
      } else {
        const items = await getGuestCart();
        setCartItems(
          items.map((i) => ({
            productId: String(i.product),
            variantId: i.variantId ? String(i.variantId) : null,
            quantity: i.quantity,
          })),
        );
      }
    } catch {
      /* keep the previous badge count when a refresh fails */
    }
  }, [user]);

  const refreshWishlist = useCallback(async () => {
    if (!user) {
      setWishlistIds([]);
      return;
    }
    try {
      const data = await getWishlist();
      setWishlistIds((data.items || []).map((i) => String(i.productId)));
    } catch {
      setWishlistIds([]);
    }
  }, [user]);

  useEffect(() => {
    queueMicrotask(() => {
      refreshCart();
      refreshWishlist();
    });
  }, [refreshCart, refreshWishlist]);

  const addToCart = useCallback(
    async (product, quantity = 1, variantId) => {
      const id = product?._id || product?.productId || product;
      if (user) await addUserToCart(id, quantity, variantId);
      else await addGuestItem({ _id: id }, variantId, quantity);
      await refreshCart();
      if (user) await refreshWishlist();
    },
    [user, refreshCart, refreshWishlist],
  );

  const changeQuantity = useCallback(
    async (productId, quantity, variantId) => {
      if (user) {
        if (quantity <= 0) await removeUserFromCart(productId, variantId);
        else await setUserQuantity(productId, quantity, variantId);
      } else if (quantity <= 0) {
        await removeGuestItem(productId, variantId);
      } else {
        await setGuestQuantity(productId, quantity, variantId);
      }
      await refreshCart();
    },
    [user, refreshCart],
  );

  const removeFromCart = useCallback(
    async (productId, variantId) => {
      if (user) await removeUserFromCart(productId, variantId);
      else await removeGuestItem(productId, variantId);
      await refreshCart();
    },
    [user, refreshCart],
  );

  const toggleWishlist = useCallback(
    async (productId) => {
      if (!user) return false;
      const result = await toggleWishlistApi(productId);
      await refreshWishlist();
      return result.saved;
    },
    [user, refreshWishlist],
  );

  const value = useMemo(
    () => ({
      user,
      cartItems,
      cartQtyById: cartItems.reduce((map, item) => {
        const key = String(item.productId);
        map[key] = (map[key] || 0) + item.quantity;
        return map;
      }, {}),
      cartCount: cartItems.reduce((sum, i) => sum + i.quantity, 0),
      wishlistIds,
      wishlistCount: wishlistIds.length,
      refreshCart,
      refreshWishlist,
      addToCart,
      changeQuantity,
      removeFromCart,
      toggleWishlist,
    }),
    [user, cartItems, wishlistIds, refreshCart, refreshWishlist, addToCart, changeQuantity, removeFromCart, toggleWishlist],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useShop() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used within ShopProvider");
  return ctx;
}
