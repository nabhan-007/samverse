import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/axios";
import { setAuth } from "../api/auth";
import { mergeGuestCart } from "../api/cart";
import AuthLayout from "../components/AuthLayout";
import PasswordField from "../components/PasswordField";
import SsoButtons from "../components/SsoButtons";
import safeNext from "../utils/safeNext";
import { emailError, hasErrors } from "../utils/validation";

const validate = ({ email, password }) => {
  const errors = {};
  const mail = emailError(email);
  if (mail) errors.email = mail;
  if (typeof password !== "string" || !password)
    errors.password = "Password is required";
  return errors;
};

export default function SignIn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const blocked = params.get("blocked") === "1";
  const next = safeNext(params.get("next"));
  const signupTo =
    next !== "/" ? `/signup?next=${encodeURIComponent(next)}` : "/signup";
  const [form, setForm] = useState({ email: "", password: "" });
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const change = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (errors[e.target.name]) setErrors({ ...errors, [e.target.name]: "" });
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    const found = validate(form);
    setErrors(found);
    if (hasErrors(found)) return;
    setLoading(true);
    try {
      const { data } = await api.post("/user/auth/login", {
        ...form,
        remember,
      });
      setAuth(data.token, data.user);
      await mergeGuestCart();
      navigate(next);
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else setError(err.response?.data?.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Sign In"
      subtitle="Enter your credentials to access your account."
    >
      <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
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
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
            {error}
          </p>
        )}

        <div>
          <label htmlFor="signin-email" className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600">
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
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "signin-email-error" : undefined}
            className={`h-11 w-full rounded-lg border px-3.5 text-[15px] outline-none transition placeholder:text-slate-400 focus:ring-2 ${
              errors.email
                ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                : "border-slate-300 focus:border-brand focus:ring-brand/15"
            }`}
          />
          {errors.email && (
            <p id="signin-email-error" className="mt-1.5 text-xs text-red-600">
              {errors.email}
            </p>
          )}
        </div>

        <PasswordField
          id="signin-password"
          name="password"
          label="Password"
          autoComplete="current-password"
          value={form.password}
          onChange={change}
          placeholder="••••••••"
          error={errors.password}
        />

        <div className="flex items-center justify-between gap-3 text-sm">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-slate-600">
            <input
              type="checkbox"
              name="remember"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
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
          className="h-11 w-full rounded-lg bg-brand text-[15px] font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>
      </form>

      <SsoButtons action="Sign in" next={next} />

      <p className="mt-4 text-center text-sm text-slate-600">
        Don't have an account?{" "}
        <Link to={signupTo} className="font-medium text-brand hover:underline">
          Sign up
        </Link>
      </p>
    </AuthLayout>
  );
}
