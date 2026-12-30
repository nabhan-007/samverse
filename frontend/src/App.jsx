import { lazy, Suspense, useEffect, useRef } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import Header from "./components/Header";
import LogoLoader from "./components/LogoLoader";
import Footer from "./components/Footer";
import ScrollRestoration from "./components/ScrollRestoration";
import ErrorBoundary from "./components/ErrorBoundary";
import ToastHost from "./components/ToastHost";
import AdminShell from "./components/admin/AdminShell";
import { ShopProvider } from "./context/ShopContext";
import routeTitle from "./utils/routeTitle";
import Home from "./pages/Home";

const SignIn = lazy(() => import("./pages/SignIn"));
const SignUp = lazy(() => import("./pages/SignUp"));
const VerifyOtp = lazy(() => import("./pages/VerifyOtp"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Profile = lazy(() => import("./pages/Profile"));
const EditProfile = lazy(() => import("./pages/EditProfile"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const ProductListing = lazy(() => import("./pages/ProductListing"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const Cart = lazy(() => import("./pages/Cart"));
const Checkout = lazy(() => import("./pages/Checkout"));
const OrderSuccess = lazy(() => import("./pages/OrderSuccess"));
const PaymentFailed = lazy(() => import("./pages/PaymentFailed"));
const Orders = lazy(() => import("./pages/Orders"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const Wallet = lazy(() => import("./pages/Wallet"));
const Wishlist = lazy(() => import("./pages/Wishlist"));
const Coupons = lazy(() => import("./pages/Coupons"));
const NotFound = lazy(() => import("./pages/NotFound"));
const LoaderPreview = import.meta.env.DEV
  ? lazy(() => import("./pages/LoaderPreview"))
  : null;
const Support = lazy(() => import("./pages/Support"));
const AdminSignIn = lazy(() => import("./pages/admin/AdminSignIn"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminCategories = lazy(() => import("./pages/admin/AdminCategories"));
const AdminProducts = lazy(() => import("./pages/admin/AdminProducts"));
const AdminProductForm = lazy(() => import("./pages/admin/AdminProductForm"));
const AdminReviews = lazy(() => import("./pages/admin/AdminReviews"));
const AdminCoupons = lazy(() => import("./pages/admin/AdminCoupons"));
const AdminOffers = lazy(() => import("./pages/admin/AdminOffers"));
const AdminOrders = lazy(() => import("./pages/admin/AdminOrders"));
const AdminReturns = lazy(() => import("./pages/admin/AdminReturns"));
const AdminOrderDetail = lazy(() => import("./pages/admin/AdminOrderDetail"));
const AdminInventory = lazy(() => import("./pages/admin/AdminInventory"));
const AdminHome = lazy(() => import("./pages/admin/AdminHome"));
const AdminUserDetail = lazy(() => import("./pages/admin/AdminUserDetail"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminReports = lazy(() => import("./pages/admin/AdminReports"));

const Loading = () => <LogoLoader />;

// A render crash must not outlive the page that caused it: a new path gets a
// fresh boundary, so the header and the next link work again.
function RoutedErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <ErrorBoundary key={pathname}>{children}</ErrorBoundary>;
}

export function RouteEffects() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const previousPathname = useRef(pathname);

  useEffect(() => {
    document.title = routeTitle(pathname);
  }, [pathname]);

  useEffect(() => {
    const previous = previousPathname.current;
    previousPathname.current = pathname;
    if (previous === pathname || navigationType === "POP" || hash) return undefined;
    let focused = document.getElementById("main-content");
    focused?.focus({ preventScroll: true });
    // Lazy routes keep the old page (or a fallback) on screen until the chunk
    // lands, so focus the replacement main when it mounts.
    const observer = new MutationObserver(() => {
      const main = document.getElementById("main-content");
      if (!main || main === focused) return;
      main.focus({ preventScroll: true });
      observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname, hash, navigationType]);

  return null;
}

function Storefront() {
  return (
    <ShopProvider>
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:z-50 focus:m-3 focus:inline-block focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <Header />
      <main id="main-content" tabIndex={-1} className="flex min-h-[calc(100dvh-57px)] flex-1 flex-col outline-none md:min-h-[calc(100dvh-105px)]">
        <RoutedErrorBoundary>
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/products" element={<ProductListing />} />
          <Route path="/products/:id" element={<ProductDetail />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order-success/:orderRef" element={<OrderSuccess />} />
          <Route path="/payment-failed/:attemptRef" element={<PaymentFailed />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/orders/:orderRef" element={<OrderDetail />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/coupons" element={<Coupons />} />
          <Route path="/support" element={<Support />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/verify-otp" element={<VerifyOtp />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/profile/edit" element={<EditProfile />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          {LoaderPreview && <Route path="/loader-preview" element={<LoaderPreview />} />}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </RoutedErrorBoundary>
      </main>
      <Footer />
    </div>
    </ShopProvider>
  );
}

function Admin() {
  return (
    <RoutedErrorBoundary>
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route path="login" element={<AdminSignIn />} />
      <Route path="dashboard" element={<AdminDashboard />} />
      <Route path="reports" element={<AdminReports />} />
      <Route path="home" element={<AdminHome />} />
      <Route path="users" element={<AdminUsers />} />
      <Route path="users/:id" element={<AdminUserDetail />} />
      <Route path="categories" element={<AdminCategories />} />
      <Route path="products" element={<AdminProducts />} />
      <Route path="inventory" element={<AdminInventory />} />
      <Route path="products/new" element={<AdminProductForm />} />
      <Route path="products/:id" element={<AdminProductForm />} />
      <Route path="reviews" element={<AdminReviews />} />
      <Route path="coupons" element={<AdminCoupons />} />
      <Route path="offers" element={<AdminOffers />} />
      <Route path="orders" element={<AdminOrders />} />
      <Route path="returns" element={<AdminReturns />} />
      <Route path="orders/:orderRef" element={<AdminOrderDetail />} />
      <Route
        path="*"
        element={
          <AdminShell title="Page not found" subtitle="That admin page does not exist">
            <NotFound />
          </AdminShell>
        }
      />
    </Routes>
    </Suspense>
    </RoutedErrorBoundary>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <ScrollRestoration />
        <RouteEffects />
        <ToastHost />
        <Routes>
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<Storefront />} />
        </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
