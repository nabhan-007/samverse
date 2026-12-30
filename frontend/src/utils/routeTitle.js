const TITLES = {
  "/": "Samverse",
  "/products": "Products | Samverse",
  "/cart": "Your cart | Samverse",
  "/checkout": "Checkout | Samverse",
  "/orders": "My orders | Samverse",
  "/wallet": "My wallet | Samverse",
  "/wishlist": "My wishlist | Samverse",
  "/coupons": "Offers | Samverse",
  "/support": "Support | Samverse",
  "/signin": "Sign in | Samverse",
  "/signup": "Create account | Samverse",
  "/verify-otp": "Verify your email | Samverse",
  "/forgot-password": "Forgot password | Samverse",
  "/reset-password": "Reset password | Samverse",
  "/profile": "My profile | Samverse",
  "/profile/edit": "Edit profile | Samverse",
  "/auth/callback": "Signing in | Samverse",
  "/loader-preview": "Loader preview | Samverse",
  "/admin/login": "Admin sign in | Samverse",
  "/admin/dashboard": "Dashboard | Samverse Admin",
  "/admin/reports": "Reports | Samverse Admin",
  "/admin/home": "Home page | Samverse Admin",
  "/admin/users": "Users | Samverse Admin",
  "/admin/categories": "Categories | Samverse Admin",
  "/admin/products": "Products | Samverse Admin",
  "/admin/products/new": "New product | Samverse Admin",
  "/admin/inventory": "Inventory | Samverse Admin",
  "/admin/reviews": "Reviews | Samverse Admin",
  "/admin/coupons": "Coupons | Samverse Admin",
  "/admin/orders": "Orders | Samverse Admin",
  "/admin/returns": "Returns | Samverse Admin",
};

const DYNAMIC = [
  [/^\/products\/[^/]+$/, "Product | Samverse"],
  [/^\/order-success\/[^/]+$/, "Order confirmed | Samverse"],
  [/^\/payment-failed\/[^/]+$/, "Payment failed | Samverse"],
  [/^\/orders\/[^/]+$/, "Order details | Samverse"],
  [/^\/admin\/users\/[^/]+$/, "User details | Samverse Admin"],
  [/^\/admin\/products\/[^/]+$/, "Edit product | Samverse Admin"],
  [/^\/admin\/orders\/[^/]+$/, "Order details | Samverse Admin"],
];

// One place maps a pathname to its document.title; unknown routes keep the brand default.
export default function routeTitle(pathname) {
  const path = String(pathname || "/").replace(/\/+$/, "") || "/";
  if (TITLES[path]) return TITLES[path];
  const match = DYNAMIC.find(([pattern]) => pattern.test(path));
  return match ? match[1] : "Samverse";
}
