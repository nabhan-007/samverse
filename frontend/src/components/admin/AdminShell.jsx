import { Link, Navigate, NavLink, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import adminApi, { ADMIN_EVENT, clearAdmin, getAdminUser } from "../../api/admin";
import Logo from "../Logo";
import initials from "../../utils/initials";
import useDialog from "../../utils/useDialog";

const iconProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

const HomeIcon = () => (
  <svg {...iconProps}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5.5 9.5V20h13V9.5" />
    <path d="M10 20v-5.5h4V20" />
  </svg>
);

const UsersIcon = () => (
  <svg {...iconProps}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const CategoryIcon = () => (
  <svg {...iconProps}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const ProductIcon = () => (
  <svg {...iconProps}>
    <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
    <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
  </svg>
);

const ReviewIcon = () => (
  <svg {...iconProps}>
    <path d="M20 15a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10Z" />
    <path d="M8 9h8M8 12h5" />
  </svg>
);

const CouponIcon = () => (
  <svg {...iconProps}>
    <path d="M3 8a2 2 0 0 0 2-2 2 2 0 0 1 2-2h10a2 2 0 0 1 2 2 2 2 0 0 0 2 2v8a2 2 0 0 0-2 2 2 2 0 0 1-2 2H7a2 2 0 0 1-2-2 2 2 0 0 0-2-2V8Z" />
    <path d="M12 7v10" strokeDasharray="2 2" />
  </svg>
);

const OfferIcon = () => (
  <svg {...iconProps}>
    <path d="M20.6 13.4 11 3.8H4v7l9.6 9.6a2 2 0 0 0 2.8 0l4.2-4.2a2 2 0 0 0 0-2.8Z" />
    <circle cx="7.5" cy="7.5" r="1.2" />
  </svg>
);

const OrderIcon = () => (
  <svg {...iconProps}>
    <path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7Z" />
    <path d="M3.5 8.8 12 13.5l8.5-4.7" />
    <path d="M12 13.5V21" />
  </svg>
);

const ReturnsIcon = () => (
  <svg {...iconProps}>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v5h5" />
  </svg>
);

const InventoryIcon = () => (
  <svg {...iconProps}>
    <path d="M3 8h18v11.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5V8Z" />
    <path d="M7.5 8V4.5A1.5 1.5 0 0 1 9 3h6a1.5 1.5 0 0 1 1.5 1.5V8" />
    <path d="M7.5 13h9" />
  </svg>
);

const DashboardIcon = () => (
  <svg {...iconProps}>
    <path d="M4 20V10" />
    <path d="M10 20V4" />
    <path d="M16 20v-7" />
    <path d="M22 20H2" />
  </svg>
);

const ReportIcon = () => (
  <svg {...iconProps}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
    <path d="M14 3v5h5" />
    <path d="M9 13h6M9 17h4" />
  </svg>
);

const StoreIcon = () => (
  <svg {...iconProps}>
    <path d="M19 12H5" />
    <path d="m12 19-7-7 7-7" />
  </svg>
);

const SignOutIcon = () => (
  <svg {...iconProps}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" x2="9" y1="12" y2="12" />
  </svg>
);

const NAV = [
  { to: "/admin/dashboard", label: "Dashboard", icon: <DashboardIcon /> },
  { to: "/admin/home", label: "Home page", icon: <HomeIcon /> },
  { to: "/admin/orders", label: "Orders", icon: <OrderIcon /> },
  { to: "/admin/returns", label: "Returns", icon: <ReturnsIcon /> },
  { to: "/admin/reports", label: "Reports", icon: <ReportIcon /> },
  { to: "/admin/users", label: "Users", icon: <UsersIcon /> },
  { to: "/admin/categories", label: "Categories", icon: <CategoryIcon /> },
  { to: "/admin/products", label: "Products", icon: <ProductIcon /> },
  { to: "/admin/inventory", label: "Inventory", icon: <InventoryIcon /> },
  { to: "/admin/reviews", label: "Reviews", icon: <ReviewIcon /> },
  { to: "/admin/coupons", label: "Coupons", icon: <CouponIcon /> },
  { to: "/admin/offers", label: "Offers", icon: <OfferIcon /> },
];

export default function AdminShell({ title, subtitle, children }) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const suppressDrawerRestore = useRef(false);
  const drawerRef = useDialog(() => setMenuOpen(false), menuOpen, suppressDrawerRestore);
  const [, setSessionTick] = useState(0);
  useEffect(() => {
    const sync = () => setSessionTick((tick) => tick + 1);
    window.addEventListener(ADMIN_EVENT, sync);
    return () => window.removeEventListener(ADMIN_EVENT, sync);
  }, []);
  const admin = getAdminUser();

  if (!admin) return <Navigate to="/admin/login" replace />;

  const closeMenu = () => setMenuOpen(false);
  const onDrawerClick = (event) => {
    if (!event.target.closest?.("a[href]")) return;
    suppressDrawerRestore.current = true;
    setMenuOpen(false);
  };

  const signOut = () => {
    adminApi.post("/user/auth/logout", { scope: "admin" }).catch(() => {});
    clearAdmin();
    navigate("/admin/login");
  };

  const navClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
      isActive
        ? "bg-white/[0.08] text-white"
        : "text-white/55 hover:bg-white/[0.04] hover:text-white"
    }`;

  const sidebar = (onNavigate = () => {}) => (
    <>
      <Link to="/admin/users" onClick={onNavigate} className="flex items-center gap-2.5 px-2">
        <Logo className="h-9 w-9" />
        <span className="text-[19px] font-semibold tracking-tight text-[#4d7cff]">
          Samverse
        </span>
      </Link>
      <nav className="mt-10 space-y-1">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} className={navClass} onClick={onNavigate}>
            {item.icon}
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-3">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/45 transition hover:bg-white/[0.04] hover:text-white"
        >
          <StoreIcon />
          Back to store
        </Link>

        <div className="rounded-2xl bg-white/[0.06] p-2.5 ring-1 ring-white/5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">
              {initials(admin?.name || "Samverse Admin")}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">
                {admin?.name || "Samverse Admin"}
              </p>
              <p className="text-[11px] text-white/40">Administrator</p>
            </div>
            <button
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <SignOutIcon />
            </button>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-dvh bg-[#f4f7fd]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:z-50 focus:m-3 focus:inline-block focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col overflow-hidden bg-[#0b0b10] px-4 py-6 md:flex">
        {sidebar()}
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={closeMenu}
            className="absolute inset-0 h-full w-full cursor-default bg-slate-900/50"
          />
          <div
            ref={drawerRef}
            onClick={onDrawerClick}
            id="admin-mobile-nav"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            tabIndex={-1}
            className="absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col overflow-y-auto bg-[#0b0b10] px-4 py-6 shadow-xl outline-none"
          >
            {sidebar()}
          </div>
        </div>
      )}

      <div className="flex min-h-dvh flex-col md:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                suppressDrawerRestore.current = false;
                setMenuOpen(true);
              }}
              aria-label="Open admin navigation"
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
              aria-controls="admin-mobile-nav"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 md:hidden"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
            <Logo className="h-8 w-8 md:hidden" />
            <div className="min-w-0">
              <h1 className="truncate text-[17px] font-semibold tracking-tight text-slate-900">
                {title}
              </h1>
              {subtitle && (
                <p className="truncate text-xs text-slate-500">{subtitle}</p>
              )}
            </div>
          </div>

          <button
            onClick={signOut}
            className="h-9 shrink-0 rounded-lg border border-slate-200 px-3.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 md:hidden"
          >
            Sign out
          </button>
        </header>

        <main
          key={admin._id || admin.email || admin.name || "admin"}
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 outline-none md:px-8 md:py-4"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
