import { Link } from "react-router-dom";
import Avatar from "../Avatar";

const linkCls = (active) =>
  `block whitespace-nowrap rounded-lg px-3 py-2.5 text-sm transition ${
    active ? "bg-brand/10 font-semibold text-brand" : "text-slate-700 hover:bg-slate-50"
  }`;

export default function SettingsNav({ profile, active, onSignOut }) {
  return (
    <aside className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-24">
      <div className="flex items-center gap-3 px-1 pb-3">
        <Avatar url={profile.avatar} name={profile.name} className="h-11 w-11 shrink-0 rounded-full" textClassName="text-sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{profile.name}</p>
          <p className="truncate text-xs text-slate-500">{profile.email}</p>
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-t border-slate-100 pt-3 lg:flex-col lg:overflow-visible" aria-label="Account settings">
        <Link to="/profile" className={linkCls(active === "profile")}>My Profile</Link>
        <Link to="/orders" className={linkCls(false)}>My orders</Link>
        <Link to="/profile/edit#personal" className={linkCls(active === "edit")}>Personal information</Link>
        <Link to="/profile/edit#email" className={linkCls(false)}>Change email</Link>
        <Link to="/profile/edit#password" className={linkCls(false)}>Security settings</Link>
        <Link to="/profile#addresses" className={linkCls(false)}>Saved addresses</Link>
        <Link to="/wishlist" className={linkCls(false)}>My wishlist</Link>
        <Link to="/coupons" className={linkCls(false)}>Coupons</Link>
        {onSignOut && (
          <button type="button" onClick={onSignOut} className="block whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm font-medium text-red-600 transition hover:bg-red-50">
            Sign out
          </button>
        )}
      </nav>
    </aside>
  );
}
