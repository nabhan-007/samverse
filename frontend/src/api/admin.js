import axios from "axios";
import { API_BASE } from "./axios";

// The admin access token is memory-only; the httpOnly admin refresh cookie
// renews it after a reload. `adminUser` is the non-secret session marker.
let adminToken = null;
export const ADMIN_EVENT = "samverse-admin";

// Remove the copy older builds kept in localStorage.
localStorage.removeItem("adminToken");

// Another tab logged out or switched admin: drop this tab's in-memory token
// and let mounted admin screens re-check the session marker. localStorage.clear()
// fires with key === null, so treat that as a session change too.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.storageArea && event.storageArea !== localStorage) return;
    if (event.key !== null && event.key !== "adminUser") return;
    adminToken = null;
    window.dispatchEvent(new Event(ADMIN_EVENT));
  });
}

export const getAdminToken = () => adminToken;

export const getAdminUser = () => {
  try {
    const user = JSON.parse(localStorage.getItem("adminUser") || "null");
    return user && typeof user === "object" && !Array.isArray(user) ? user : null;
  } catch {
    return null;
  }
};

// The admin refresh token lives in its own httpOnly cookie.
export const setAdmin = (token, user) => {
  adminToken = token;
  localStorage.setItem("adminUser", JSON.stringify(user));
};

export const clearAdmin = () => {
  adminToken = null;
  localStorage.removeItem("adminUser");
};

const adminApi = axios.create({ baseURL: API_BASE, withCredentials: true, timeout: 15000 });

adminApi.interceptors.request.use((config) => {
  const token = getAdminToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let renewal = null;

const hasAdmin = () => Boolean(getAdminUser());

const refresh = () =>
  axios
    .post(
      `${API_BASE}/user/auth/refresh`,
      { scope: "admin" },
      { withCredentials: true, timeout: 15000 },
    )
    .then(({ data }) => {
      adminToken = data.token;
      return data.token;
    });

const renew = () => {
  if (!hasAdmin()) return Promise.reject(new Error("No admin session"));

  if (!renewal) {
    // Same cross-tab lock as the shopper client, separate name for admin cookie.
    const run = () =>
      navigator.locks
        ? navigator.locks.request("samverse-admin-refresh", { mode: "exclusive" }, refresh)
        : refresh();
    renewal = run().finally(() => {
      renewal = null;
    });
  }
  return renewal;
};

adminApi.interceptors.response.use(
  (res) => res,
  async (error) => {
    const res = error.response;
    const config = error.config;

    if (
      res?.status === 401 &&
      config &&
      !config._retried &&
      hasAdmin() &&
      !String(config.url).includes("/auth/")
    ) {
      config._retried = true;
      try {
        const token = await renew();
        config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
        return adminApi(config);
      } catch (renewError) {
        if ([401, 403].includes(renewError?.response?.status)) {
          clearAdmin();
          if (window.location.pathname !== "/admin/login")
            window.location.replace("/admin/login");
        }
        return Promise.reject(error);
      }
    }

    // A token without its adminUser cannot renew. Clear it so the login page
    // does not bounce straight back to an unauthorised screen.
    if (res?.status === 401 && !String(config?.url).includes("/auth/")) {
      clearAdmin();
      if (window.location.pathname !== "/admin/login")
        window.location.replace("/admin/login");
    }

    return Promise.reject(error);
  },
);

export default adminApi;
