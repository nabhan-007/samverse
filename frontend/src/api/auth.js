import { useEffect, useState } from "react";

const EVENT = "samverse-auth";

// The access token lives in memory only: page scripts still need it for the
// Authorization header, but a stored copy would outlive an XSS. The refresh
// token is an httpOnly cookie, so a reload renews through it silently.
let accessToken = null;

// Remove the copy older builds kept in localStorage.
localStorage.removeItem("token");

export const getToken = () => accessToken;

export const setToken = (token) => {
  accessToken = token;
};

export const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
};

// The public user object stays as the session marker; the token does not.
export const setAuth = (token, user) => {
  accessToken = token;
  localStorage.setItem("user", JSON.stringify(user));
  window.dispatchEvent(new Event(EVENT));
};

export const clearAuth = () => {
  accessToken = null;
  localStorage.removeItem("user");
  window.dispatchEvent(new Event(EVENT));
};

export default function useAuth() {
  const [user, setUser] = useState(getUser);

  useEffect(() => {
    const sync = () => setUser(getUser());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return user;
}
