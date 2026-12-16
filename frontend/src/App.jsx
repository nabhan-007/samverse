import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import Header from "./components/Header";
import LogoLoader from "./components/LogoLoader";
import Footer from "./components/Footer";
import ScrollRestoration from "./components/ScrollRestoration";
import ErrorBoundary from "./components/ErrorBoundary";
import ToastHost from "./components/ToastHost";
import AdminShell from "./components/admin/AdminShell";
import { ShopProvider } from "./context/ShopContext";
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
const Orders = lazy(() => import("./pages/Orders"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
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
const AdminOrders = lazy(() => import("./pages/admin/AdminOrders"));
const AdminReturns = lazy(() => import("./pages/admin/AdminReturns"));
const AdminOrderDetail = lazy(() => import("./pages/admin/AdminOrderDetail"));
const AdminInventory = lazy(() => import("./pages/admin/AdminInventory"));
const AdminHome = lazy(() => import("./pages/admin/AdminHome"));
const AdminUserDetail = lazy(() => import("./pages/admin/AdminUserDetail"));

const Loading = () => <LogoLoader />;

// A render crash must not outlive the page that caused it: a new path gets a
// fresh boundary, so the header and the next link work again.
function RoutedErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <ErrorBoundary key={pathname}>{children}</ErrorBoundary>;
}

function Storefront() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="flex min-h-[calc(100dvh-57px)] flex-1 flex-col md:min-h-[calc(100dvh-105px)]">
        <RoutedErrorBoundary>
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/products" element={<ProductListing />} />
          <Route path="/products/:id" element={<ProductDetail />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order-success/:orderRef" element={<OrderSuccess />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/orders/:orderRef" element={<OrderDetail />} />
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
  );
}

function Admin() {
  return (
    <RoutedErrorBoundary>
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route path="login" element={<AdminSignIn />} />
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
      <ScrollRestoration />
      <ToastHost />
      <ShopProvider>
        <Routes>
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<Storefront />} />
        </Routes>
      </ShopProvider>
    </BrowserRouter>
  );
}
