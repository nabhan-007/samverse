import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../api/auth";
import { getCart, getWishlist } from "../api/cart";
import { guestCartCount } from "../utils/guestCart";
import Avatar from "./Avatar";
import Logo from "./Logo";

const SearchIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-5 w-5"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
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

export default function Header() {
  const user = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const searchParam = params.get("search") || "";
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [counts, setCounts] = useState({ cart: 0, wishlist: 0 });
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

  useEffect(() => {
    if (!user) {
      guestCartCount()
        .then((cart) => setCounts({ cart, wishlist: 0 }))
        .catch(() => setCounts({ cart: 0, wishlist: 0 }));
      return;
    }
    Promise.all([
      getCart().catch(() => ({ count: 0 })),
      getWishlist().catch(() => ({ count: 0 })),
    ]).then(([cart, wishlist]) =>
      setCounts({ cart: cart.count, wishlist: wishlist.count }),
    );
  }, [user]);

  const badge = (n) =>
    n > 0 ? (
      <span className="absolute -right-2 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
        {n}
      </span>
    ) : null;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center gap-4 px-4 md:h-16 md:gap-10 md:px-12">
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <Logo />
          <span className="text-xl font-bold tracking-tight text-brand md:text-2xl">
            Samverse
          </span>
        </Link>

        <SearchField
          key={searchFieldKey}
          initialValue={searchInitial}
          onSearch={submitSearch}
          className="relative mx-auto hidden w-full max-w-[560px] md:block"
        />

        <nav className="ml-auto flex shrink-0 items-center gap-4 md:gap-7">
          <button type="button" onClick={() => setMobileSearchOpen((v) => !v)} aria-label="Search" aria-expanded={mobileSearchOpen} className="text-slate-600 md:hidden">
            <SearchIcon />
          </button>
          <Link to="/wishlist" aria-label="Wishlist" title="Wishlist" className="relative text-brand hover:opacity-70">
            <HeartIcon />
            {badge(counts.wishlist)}
          </Link>
          <Link to="/cart" aria-label="Cart" title="Cart" className="relative text-brand hover:opacity-70">
            <CartIcon />
            {badge(counts.cart)}
          </Link>
          <Link
            to={user ? "/profile" : "/signin"}
            className="flex items-center gap-2 text-[15px] font-medium text-brand hover:underline"
          >
            {user ? (
              <>
                <Avatar
                  url={user.avatar}
                  name={user.name}
                  className="h-8 w-8"
                  textClassName="text-xs"
                />
                <span className="hidden sm:inline">{user.name?.split(" ")[0]}</span>
              </>
            ) : (
              "Sign In"
            )}
          </Link>
        </nav>
      </div>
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
