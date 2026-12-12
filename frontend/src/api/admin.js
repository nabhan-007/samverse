import axios from "axios";
import { API_BASE } from "./axios";

export const getAdminToken = () => localStorage.getItem("adminToken");

// The admin refresh token lives in its own httpOnly cookie.
export const setAdmin = (token, user) => {
  localStorage.setItem("adminToken", token);
  localStorage.setItem("adminUser", JSON.stringify(user));
};

export const clearAdmin = () => {
  localStorage.removeItem("adminToken");
  localStorage.removeItem("adminUser");
};

const adminApi = axios.create({ baseURL: API_BASE, withCredentials: true, timeout: 15000 });

adminApi.interceptors.request.use((config) => {
  const token = getAdminToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let renewal = null;

const hasAdmin = () => Boolean(localStorage.getItem("adminUser"));

const renew = () => {
  if (!hasAdmin()) return Promise.reject(new Error("No admin session"));

  if (!renewal) {
    renewal = axios
      .post(
        `${API_BASE}/user/auth/refresh`,
        { scope: "admin" },
        { withCredentials: true, timeout: 15000 },
      )
      .then(({ data }) => {
        localStorage.setItem("adminToken", data.token);
        return data.token;
      })
      .finally(() => {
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
      } catch {
        clearAdmin();
        if (window.location.pathname !== "/admin/login")
          window.location.replace("/admin/login");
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
