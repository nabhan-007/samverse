import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/axios";
import { setAuth } from "../api/auth";
import { mergeGuestCart } from "../api/cart";
import AuthLayout from "../components/AuthLayout";
import SsoButtons from "../components/SsoButtons";

export default function SignIn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const blocked = params.get("blocked") === "1";
  const next = params.get("next");
  const [form, setForm] = useState({ email: "", password: "" });
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post("/user/auth/login", form);
      setAuth(data.token, data.user, data.refreshToken);
      await mergeGuestCart();
      navigate(next || "/");
    } catch (err) {
      const errors = err.response?.data?.errors;
      setError(
        errors
          ? Object.values(errors)[0]
          : err.response?.data?.message || "Something went wrong",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Sign In"
      subtitle="Enter your credentials to access your account."
    >
      <form onSubmit={submit} className="mt-6 space-y-4">
        {blocked && !error && (
          <p
            role="status"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
          >
            Your account has been blocked. Contact support if you think this is
            a mistake.
          </p>
        )}

        {error && (
          <p className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
            {error}
          </p>
        )}

        <div>
          <label htmlFor="signin-email" className="mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-700">
            Email address
          </label>
          <input
            id="signin-email"
            autoComplete="email"
            name="email"
            type="email"
            value={form.email}
            onChange={change}
            placeholder="name@example.com"
            className="h-12 w-full rounded-lg border border-slate-300 px-4 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
        </div>

        <div>
          <label htmlFor="signin-password" className="mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-700">
            Password
          </label>
          <div className="relative">
            <input
              id="signin-password"
              autoComplete="current-password"
              name="password"
              type={show ? "text" : "password"}
              value={form.password}
              onChange={change}
              placeholder="••••••••"
              className="h-12 w-full rounded-lg border border-slate-300 px-4 pr-12 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400 hover:text-slate-600"
            >
              {show ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-sm">
          <label className="flex items-center gap-2 text-slate-600">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 accent-brand"
            />
            Remember me
          </label>
          <Link
            to="/forgot-password"
            className="font-medium text-brand hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <button
          disabled={loading}
          className="h-13 w-full rounded-lg bg-brand text-[15px] font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>
      </form>

      <SsoButtons />

      <p className="mt-6 text-center text-sm text-slate-600">
        Don't have an account?{" "}
        <Link to="/signup" className="font-medium text-brand hover:underline">
          Sign up
        </Link>
      </p>
    </AuthLayout>
  );
}
