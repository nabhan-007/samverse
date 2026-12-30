import axios from "axios";
import { clearAuth, getToken, setToken } from "./auth";

export const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const assetUrl = (path) => {
  if (!path) return null;
  // provider photos, blob previews and safe raster data URLs pass through; uploads are paths on our API
  return /^(https?:\/\/|blob:|data:image\/(?!svg\+xml))/i.test(path) ? path : `${API_BASE}${path}`;
};

// A hung call must fail into the normal error state, not spin forever.
const api = axios.create({ baseURL: API_BASE, withCredentials: true, timeout: 15000 });

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// One renewal at a time: several requests can hit an expired access token in
// the same second, and they must all wait for the same new pair.
let renewal = null;

// The refresh token is an httpOnly cookie, invisible to JavaScript. The user
// object is the non-secret marker that a session exists.
const hasSession = () => Boolean(localStorage.getItem("user"));

// Pages that already require a signed-in shopper; a failed renewal there
// returns to sign-in. Public pages only clear the stale session marker.
const PROTECTED_PATHS = [
  "/profile",
  "/orders",
  "/order-success",
  "/payment-failed",
  "/wallet",
  "/wishlist",
  "/checkout",
];

const isProtectedPath = (pathname) =>
  PROTECTED_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

const refresh = () =>
  axios
    .post(`${API_BASE}/user/auth/refresh`, {}, { withCredentials: true, timeout: 15000 })
    .then(({ data }) => {
      setToken(data.token);
      return data.token;
    });

const renew = () => {
  if (!hasSession()) return Promise.reject(new Error("No session to renew"));

  if (!renewal) {
    // Tabs share the refresh cookie; one renewal at a time across all of them
    // so two rotating requests cannot trip server-side replay revocation.
    const run = () =>
      navigator.locks
        ? navigator.locks.request("samverse-refresh", { mode: "exclusive" }, refresh)
        : refresh();
    renewal = run().finally(() => {
      renewal = null;
    });
  }
  return renewal;
};

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const res = error.response;
    const config = error.config;

    // A guest has no session marker, so a 401 there is final, not a renewal.
    if (
      res?.status === 401 &&
      config &&
      !config._retried &&
      hasSession() &&
      !String(config.url).includes("/auth/")
    ) {
      config._retried = true;
      try {
        const token = await renew();
        config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
        return api(config);
      } catch (renewError) {
        const renewRes = renewError?.response;
        if (renewRes?.status === 403 && renewRes.data?.code === "ACCOUNT_BLOCKED") {
          clearAuth();
          if (window.location.pathname !== "/signin")
            window.location.replace("/signin?blocked=1");
        } else if ([401, 403].includes(renewRes?.status)) {
          clearAuth();
          if (isProtectedPath(window.location.pathname))
            window.location.replace(
              `/signin?next=${encodeURIComponent(window.location.pathname + (window.location.search || ""))}`,
            );
        }
        return Promise.reject(error);
      }
    }

    // a block must explain itself instead of looking like a random logout
    if (res?.status === 403 && res.data?.code === "ACCOUNT_BLOCKED") {
      clearAuth();
      if (window.location.pathname !== "/signin")
        window.location.replace("/signin?blocked=1");
    }

    return Promise.reject(error);
  },
);

export default api;
