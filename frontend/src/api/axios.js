import axios from "axios";
import { clearAuth } from "./auth";

export const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const assetUrl = (path) => {
  if (!path) return null;
  // provider photos are absolute URLs; uploads are paths on our API
  return /^https?:\/\//.test(path) ? path : `${API_BASE}${path}`;
};

const api = axios.create({ baseURL: API_BASE });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// a block must explain itself instead of looking like a random logout
api.interceptors.response.use(
  (res) => res,
  (error) => {
    const res = error.response;
    if (res?.status === 403 && res.data?.message === "Account blocked") {
      clearAuth();
      if (window.location.pathname !== "/signin")
        window.location.replace("/signin?blocked=1");
    }
    return Promise.reject(error);
  },
);

export default api;
