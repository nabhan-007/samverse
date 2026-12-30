import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import useAuth, { clearAuth } from "../api/auth";
import api from "../api/axios";
import { getHome } from "../api/home";
import { useShop } from "../context/ShopContext";
import Avatar from "./Avatar";
import Logo from "./Logo";

const SearchIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-5 w-5"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

const HeartIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-6 w-6"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
  </svg>
);

const CartIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-6 w-6"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="9" cy="20.5" r="1.2" />
    <circle cx="19" cy="20.5" r="1.2" />
    <path d="M1.5 2.5h3l2.5 12.4a2 2 0 0 0 2 1.6h9a2 2 0 0 0 2-1.6L22 6H5.5" />
  </svg>
);

function SearchField({ initialValue, onSearch, className, autoFocus = false }) {
  const [term, setTerm] = useState(initialValue);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(term.trim());
      }}
      role="search"
      className={className}
    >
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
          <SearchIcon />
        </span>
        <input
          autoFocus={autoFocus}
          type="search"
          autoComplete="off"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          aria-label="Search products"
          placeholder="Search Galaxy phones, tablets, watches..."
          className="h-10 w-full rounded-full border border-slate-300 bg-white pl-12 pr-5 text-sm outline-none placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
      </div>
    </form>
  );
}

const PinIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-brand" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
    <circle cx="12" cy="10" r="2.6" />
  </svg>
);

const PIN_KEY = "samverse_pincode";
const readPin = () => {
  try {
    return localStorage.getItem(PIN_KEY) || "";
  } catch {
    return "";
  }
};
const writePin = (value) => {
  try {
    localStorage.setItem(PIN_KEY, value);
  } catch {
    // Storage can be blocked in private or locked-down browsers.
  }
};
const removePin = () => {
  try {
    localStorage.removeItem(PIN_KEY);
  } catch {
    // Storage can be blocked in private or locked-down browsers.
  }
};

function DeliverTo({ user }) {
  const [savedPin, setSavedPin] = useState(readPin);
  const [addressLabel, setAddressLabel] = useState("");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [saved, setSaved] = useState(false);
  const triggerRef = useRef(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);

  const close = () => {
    setOpen(false);
    setSaved(false);
  };

  useEffect(() => {
    if (!open) return undefined;
    (inputRef.current || panelRef.current)?.focus();
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      setSaved(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!saved || !open) return undefined;
    const timer = window.setTimeout(() => {
      setSaved(false);
      setOpen(false);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [saved, open]);

  useEffect(() => {
    if (!user) {
      queueMicrotask(() => setAddressLabel(""));
      return undefined;
    }
    let alive = true;
    api
      .get("/user/addresses")
      .then(({ data }) => {
        if (!alive) return;
        const list = data.data?.addresses || data.data || [];
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) {
          const city = def.city ? `${def.city[0].toUpperCase()}${def.city.slice(1)}` : "";
          setAddressLabel([city, def.pin].filter(Boolean).join(" · "));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user]);

  const label = addressLabel || savedPin || "Set pincode";

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    setDraft(savedPin);
    setError("");
    setHint("");
    setSaved(false);
    setOpen(true);
  };

  const onDraft = (event) => {
    const raw = event.target.value;
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    setDraft(digits);
    setError("");
    setSaved(false);
    setHint(/\D/.test(raw) ? "Digits only." : "");
  };

  const save = (event) => {
    event.preventDefault();
    if (saved) return;
    const pin = draft.trim();
    if (!pin) {
      setError("Enter your 6-digit pincode.");
      return;
    }
    if (pin.length < 6) {
      setError("Enter all 6 digits.");
      return;
    }
    if (!/^[1-9]\d{5}$/.test(pin)) {
      setError("Enter a valid 6-digit pincode.");
      return;
    }
    writePin(pin);
    setSavedPin(pin);
    setError("");
    setHint("");
    setSaved(true);
  };

  const clearPin = () => {
    removePin();
    setSavedPin("");
    setDraft("");
    setError("");
    setHint("");
    close();
  };

  return (
    <div className="relative hidden shrink-0 lg:block">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1.5 pl-3 pr-3.5 text-left transition hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        <PinIcon />
        <span className="leading-tight">
          <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">Deliver to</span>
          <span className="block text-sm font-semibold text-ink">{label}</span>
        </span>
      </button>
      {open && (
        <>
          <button type="button" aria-hidden="true" tabIndex={-1} onClick={close} className="fixed inset-0 z-40 cursor-default" />
          <div ref={panelRef} role="dialog" aria-label="Delivery pincode" tabIndex={-1} className="absolute left-0 top-full z-50 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-lg outline-none">
            {user && addressLabel ? (
              <>
                <p className="text-sm text-slate-600">Delivering to your saved address.</p>
                <Link to="/profile#addresses" onClick={close} className="mt-3 inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">
                  Manage addresses
                </Link>
              </>
            ) : (
              <form onSubmit={save} noValidate>
                <label htmlFor="header-pin" className="text-xs font-semibold text-slate-600">Your pincode</label>
                <input
                  ref={inputRef}
                  id="header-pin"
                  name="pincode"
                  value={draft}
                  onChange={onDraft}
                  inputMode="numeric"
                  spellCheck={false}
                  autoComplete="postal-code"
                  maxLength={6}
                  placeholder="e.g. 673001"
                  aria-invalid={error ? "true" : undefined}
                  aria-describedby="header-pin-feedback"
                  className={`mt-1.5 h-10 w-full rounded-lg border px-3 text-sm outline-none focus:ring-2 ${error ? "border-red-500 focus:border-red-500 focus:ring-red-500/15" : "border-slate-300 focus:border-brand focus:ring-brand/15"}`}
                />
                <p
                  id="header-pin-feedback"
                  role={error ? "alert" : undefined}
                  aria-live="polite"
                  className={`mt-1.5 text-xs ${error ? "font-medium text-red-600" : hint ? "text-amber-600" : saved ? "font-medium text-emerald-700" : "text-slate-500"}`}
                >
                  {error || hint || (saved ? `Delivering to ${savedPin}` : "Enter a 6-digit pincode.")}
                </p>
                <button type="submit" disabled={saved} className={`mt-3 h-10 w-full rounded-lg text-sm font-semibold text-white transition ${saved ? "bg-emerald-600" : "bg-brand hover:bg-brand-dark"}`}>
                  {saved ? "Saved" : "Save pincode"}
                </button>
                {savedPin && (
                  <button type="button" onClick={clearPin} className="mt-2 w-full text-center text-xs font-medium text-slate-500 hover:text-red-600">Clear saved pincode</button>
                )}
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function Header() {
  const user = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const searchParam = params.get("search") || "";
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const menuButtonRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    let alive = true;
    getHome()
      .then(({ data }) => {
        if (alive) setCategories((data.data?.categories || data.categories || []).filter((c) => c.slug !== "uncategorized"));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const { cartCount, wishlistCount } = useShop();
  const counts = { cart: cartCount, wishlist: wishlistCount };
  const searchFieldKey = `${location.pathname}:${searchParam}`;
  const searchInitial = location.pathname === "/products" ? searchParam : "";

  const submitSearch = (q) => {
    let next;
    if (location.pathname === "/products") {
      next = new URLSearchParams(params);
      next.delete("page");
      if (q) next.set("search", q);
      else next.delete("search");
    } else {
      next = new URLSearchParams();
      if (q) next.set("search", q);
    }
    const qs = next.toString();
    navigate(qs ? `/products?${qs}` : "/products");
    setMobileSearchOpen(false);
  };

  const badge = (n) =>
    n > 0 ? (
      <span
        key={n}
        aria-hidden="true"
        className="badge-pop pointer-events-none absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white"
      >
        {n}
      </span>
    ) : null;

  const categoryParam = location.pathname === "/products" ? params.get("category") || "" : "";
  const navCls = (active) =>
    `rounded-md px-3 py-1.5 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${active ? "font-semibold text-brand" : "text-slate-600 hover:text-brand"}`;
  const iconLinkCls =
    "relative grid h-11 w-11 place-items-center rounded-xl text-brand transition hover:bg-brand/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-2 px-4 sm:gap-4 md:h-16 md:gap-10 md:px-12">
        <Link to="/" aria-label="Samverse" className="brand-link flex shrink-0 items-center gap-2">
          <Logo />
          <span className="hidden text-xl font-bold tracking-tight text-brand min-[375px]:inline md:text-2xl">
            Samverse
          </span>
        </Link>

        <SearchField
          key={searchFieldKey}
          initialValue={searchInitial}
          onSearch={submitSearch}
          className="relative mx-auto hidden w-full max-w-[560px] md:block"
        />

        <nav className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-4 md:gap-5">
          <DeliverTo user={user} />
          <button type="button" onClick={() => setMobileSearchOpen((v) => !v)} aria-label="Search" aria-expanded={mobileSearchOpen} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-600 md:hidden">
            <SearchIcon />
          </button>
          <Link to="/wishlist" aria-label={counts.wishlist > 0 ? `Wishlist, ${counts.wishlist} ${counts.wishlist === 1 ? "item" : "items"}` : "Wishlist"} title="Wishlist" className={iconLinkCls}>
            <HeartIcon />
            {badge(counts.wishlist)}
          </Link>
          <Link to="/cart" aria-label={counts.cart > 0 ? `Cart, ${counts.cart} ${counts.cart === 1 ? "item" : "items"}` : "Cart"} title="Cart" className={iconLinkCls}>
            <CartIcon />
            {badge(counts.cart)}
          </Link>
          {user ? (
            <div className="relative">
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-controls="account-menu"
                aria-label={`Account menu for ${user.name || "your account"}`}
                className="flex items-center gap-1.5 rounded-xl px-1 py-1 text-[15px] font-medium text-brand transition hover:bg-brand/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <Avatar url={user.avatar} name={user.name} className="h-8 w-8" textClassName="text-xs" />
                <span className="hidden sm:inline">{user.name?.split(" ")[0]}</span>
              </button>
              {menuOpen && (
                <>
                  <button type="button" aria-hidden="true" tabIndex={-1} onClick={() => setMenuOpen(false)} className="fixed inset-0 z-40 cursor-default" />
                  <div id="account-menu" role="menu" className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                    <p className="truncate px-3 pb-2 pt-2 text-sm text-slate-500">{user.email}</p>
                    {[
                      ["My Profile", "/profile"],
                      ["My orders", "/orders"],
                      ["My wallet", "/wallet"],
                      ["Saved addresses", "/profile#addresses"],
                      ["My wishlist", "/wishlist"],
                      ["Offers", "/coupons"],
                    ].map(([label, to]) => (
                      <Link key={to} to={to} role="menuitem" onClick={() => setMenuOpen(false)} className="block rounded-lg px-3 py-2.5 text-[15px] text-slate-800 hover:bg-slate-50">{label}</Link>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        // Best effort: the local session goes either way. The
                        // refresh cookie is cleared by the endpoint itself.
                        api.post("/user/auth/logout").catch(() => {});
                        clearAuth();
                        setMenuOpen(false);
                        navigate("/");
                      }}
                      className="block w-full rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-red-600 hover:bg-red-50"
                    >
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <Link to="/signin" className="inline-flex min-h-11 items-center text-[15px] font-medium text-brand hover:underline">Sign In</Link>
          )}
        </nav>
      </div>
      <nav aria-label="Product categories" className="hidden border-t border-slate-100 md:block">
        <div className="mx-auto flex min-h-10 w-full max-w-[1440px] flex-wrap items-center gap-1 px-4 md:px-12">
          <Link to="/products" aria-current={location.pathname === "/products" && !categoryParam ? "page" : undefined} className={navCls(location.pathname === "/products" && !categoryParam)}>All Products</Link>
          {categories.map((c) => (
            <Link key={c._id} to={`/products?category=${c.slug}`} aria-current={categoryParam === c.slug ? "page" : undefined} className={navCls(categoryParam === c.slug)}>{c.name}</Link>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-1">
            <Link to="/coupons" aria-current={location.pathname === "/coupons" ? "page" : undefined} className={navCls(location.pathname === "/coupons")}>Offers</Link>
            <Link to="/support" aria-current={location.pathname === "/support" ? "page" : undefined} className={navCls(location.pathname === "/support")}>Support</Link>
          </div>
        </div>
      </nav>
      {mobileSearchOpen && (
        <SearchField
          key={searchFieldKey}
          initialValue={searchInitial}
          onSearch={submitSearch}
          autoFocus
          className="border-t border-slate-100 px-4 py-3 md:hidden"
        />
      )}
    </header>
  );
}
