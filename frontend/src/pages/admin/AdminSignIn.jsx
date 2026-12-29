import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import adminApi, { getAdminUser, setAdmin } from "../../api/admin";
import Logo from "../../components/Logo";
import PasswordField from "../../components/PasswordField";
import { emailError } from "../../utils/validation";

const LockIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </svg>
);

export default function AdminSignIn() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  if (getAdminUser()) return <Navigate to="/admin/users" replace />;

  const submit = async (e) => {
    e.preventDefault();
    const errors = {};
    const emailProblem = emailError(form.email);
    if (emailProblem) errors.email = emailProblem;
    if (!form.password) errors.password = "Enter your password";
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await adminApi.post("/admin/auth/login", form);
      setAdmin(data.token, data.user);
      navigate("/admin/users");
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      setError(
        fieldErrors
          ? Object.values(fieldErrors)[0]
          : err.response?.data?.message || "Could not sign in",
      );
    } finally {
      setLoading(false);
    }
  };

  const field =
    "h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-[15px] text-ink outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15";

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#f4f7fd] px-4 py-10">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[440px] bg-[radial-gradient(60%_100%_at_50%_0%,rgba(26,68,214,0.10),transparent_72%)]" />

      <div className="relative w-full max-w-[430px]">
        <div className="mb-7 flex items-center justify-center gap-3">
          <Logo className="h-10 w-10" />
          <span className="text-xl font-bold tracking-tight text-ink">Samverse</span>
          <span className="h-5 w-px bg-slate-300" />
          <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-500">
            <LockIcon />
            Admin
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-ink">Sign in</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Use your staff account to manage Samverse users.
          </p>

          <form onSubmit={submit} noValidate className="mt-7 space-y-5">
            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            <div>
              <label
                htmlFor="admin-email"
                className="mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600"
              >
                Email address
              </label>
              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                aria-describedby={fieldErrors.email ? "admin-email-error" : undefined}
                value={form.email}
                onChange={(e) => {
                  setForm({ ...form, email: e.target.value });
                  setFieldErrors((prev) => ({ ...prev, email: "" }));
                }}
                aria-invalid={fieldErrors.email ? "true" : undefined}
                placeholder="admin@samverse.in"
                className={field}
              />
              {fieldErrors.email && (
                <p id="admin-email-error" className="mt-1.5 text-xs font-medium text-red-600">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <PasswordField
              id="admin-password"
              name="password"
              label="Password"
              autoComplete="current-password"
              value={form.password}
              onChange={(e) => {
                setForm({ ...form, password: e.target.value });
                setFieldErrors((prev) => ({ ...prev, password: "" }));
              }}
              error={fieldErrors.password}
              placeholder="••••••••"
            />

            <button
              disabled={loading}
              className="h-12 w-full rounded-xl bg-brand text-[15px] font-semibold text-white transition hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-slate-500">
          Not staff?{" "}
          <Link to="/signin" className="font-medium text-brand hover:underline">
            Sign in to the store
          </Link>
        </p>
      </div>
    </div>
  );
}
