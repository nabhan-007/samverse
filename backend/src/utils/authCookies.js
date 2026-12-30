const { REFRESH_DAYS } = require("./token");

// One cookie per session kind, so a browser can hold a shopper session and an
// admin session at the same time without either sign-in replacing the other.
const COOKIE_NAMES = { user: "refreshToken", admin: "adminRefresh" };

const scopeOf = (body) => (body?.scope === "admin" ? "admin" : "user");

const options = () => ({
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
});

const readCookie = (req, name) => {
  const raw = req.headers.cookie || "";
  const hit = raw
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  if (!hit) return null;
  try {
    return decodeURIComponent(hit.slice(name.length + 1));
  } catch {
    // A malformed percent escape is treated as a missing cookie, not a 500.
    return null;
  }
};

const readRefresh = (req, scope) => readCookie(req, COOKIE_NAMES[scope]);

const setRefresh = (res, scope, raw, remember = true) =>
  res.cookie(COOKIE_NAMES[scope], raw, {
    ...options(),
    // Unchecked "Remember me" gets a session cookie that dies with the browser.
    ...(remember ? { maxAge: REFRESH_DAYS * 24 * 60 * 60 * 1000 } : {}),
  });

const clearRefresh = (res, scope) =>
  res.clearCookie(COOKIE_NAMES[scope], options());

module.exports = { scopeOf, readCookie, readRefresh, setRefresh, clearRefresh };
