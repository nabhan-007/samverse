import axios from "axios";
import { API_BASE } from "./axios";

export const getAdminToken = () => localStorage.getItem("adminToken");

export const setAdmin = (token, user, refreshToken) => {
  localStorage.setItem("adminToken", token);
  if (refreshToken) localStorage.setItem("adminRefresh", refreshToken);
  localStorage.setItem("adminUser", JSON.stringify(user));
};

export const clearAdmin = () => {
  localStorage.removeItem("adminToken");
  localStorage.removeItem("adminRefresh");
  localStorage.removeItem("adminUser");
};

const adminApi = axios.create({ baseURL: API_BASE });

adminApi.interceptors.request.use((config) => {
  const token = getAdminToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let renewal = null;

const renew = () => {
  const refreshToken = localStorage.getItem("adminRefresh");
  if (!refreshToken) return Promise.reject(new Error("No admin session"));

  if (!renewal) {
    renewal = axios
      .post(`${API_BASE}/user/auth/refresh`, { refreshToken })
      .then(({ data }) => {
        localStorage.setItem("adminToken", data.token);
        localStorage.setItem("adminRefresh", data.refreshToken);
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
      localStorage.getItem("adminRefresh") &&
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

    return Promise.reject(error);
  },
);

export default adminApi;
