import { Link, useLocation } from "react-router-dom";
import Avatar from "../Avatar";

const linkCls = (active) =>
  `block whitespace-nowrap rounded-lg px-3 py-2.5 text-sm transition ${
    active
      ? "bg-brand/10 font-semibold text-brand"
      : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
  }`;

export default function SettingsNav({ profile, onSignOut }) {
  const { pathname, hash } = useLocation();

  const isActive = (to) => {
    const [path, targetHash] = to.split("#");
    if (path !== pathname) return false;
    if (path === "/profile/edit") {
      return (hash || "#personal") === (targetHash ? `#${targetHash}` : "#personal");
    }
    if (path === "/profile") {
      return (hash || "") === (targetHash ? `#${targetHash}` : "");
    }
    return true;
  };

  return (
    <aside className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-[122px]">
      <div className="flex items-center gap-3 px-1 pb-3">
        <Avatar
          url={profile.avatar}
          name={profile.name}
          className="h-11 w-11 shrink-0 rounded-full"
          textClassName="text-sm"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{profile.name}</p>
          <p className="truncate text-xs text-slate-500">{profile.email}</p>
        </div>
      </div>
      <nav
        className="flex gap-1 overflow-x-auto border-t border-slate-100 pt-3 lg:flex-col lg:overflow-visible"
        aria-label="Account settings"
      >
        {[
          ["/profile", "My Profile"],
          ["/orders", "My orders"],
          ["/profile/edit#personal", "Personal information"],
          ["/profile/edit#email", "Change email"],
          ["/profile/edit#password", "Security settings"],
          ["/profile#addresses", "Saved addresses"],
          ["/wishlist", "My wishlist"],
          ["/coupons", "Offers"],
        ].map(([to, label]) => {
          const active = isActive(to);
          return (
            <Link
              key={to}
              to={to}
              aria-current={active ? "page" : undefined}
              className={linkCls(active)}
            >
              {label}
            </Link>
          );
        })}
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="mt-1 block whitespace-nowrap rounded-lg border-t border-slate-100 px-3 py-2.5 text-left text-sm font-medium text-red-600 transition hover:bg-red-50 lg:mt-2 lg:pt-3"
          >
            Sign out
          </button>
        )}
      </nav>
    </aside>
  );
}
