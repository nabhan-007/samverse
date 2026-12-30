// Only same-origin shopper paths: "//evil" or backslashes can leave the site,
// and /admin belongs to the admin session, not shopper sign-in.
export default function safeNext(raw) {
  if (typeof raw !== "string" || !raw.startsWith("/")) return "/";
  if (raw.startsWith("//") || raw.includes("\\")) return "/";
  const path = raw.split(/[?#]/)[0].toLowerCase();
  if (path.startsWith("/admin")) return "/";
  return raw;
}
