import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import adminApi, { getAdminToken, setAdmin } from "../../api/admin";

const LockIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </svg>
);

export default function AdminSignIn() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (getAdminToken()) return <Navigate to="/admin/users" replace />;

  const submit = async (e) => {
    e.preventDefault();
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
    "h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[15px] text-ink outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10";

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#f4f7fd] px-4 py-10">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[440px] bg-[radial-gradient(60%_100%_at_50%_0%,rgba(26,68,214,0.10),transparent_72%)]" />

      <div className="relative w-full max-w-[430px]">
        <div className="mb-7 flex items-center justify-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-brand text-lg font-bold text-white">
            S
          </span>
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

          <form onSubmit={submit} className="mt-7 space-y-5">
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
                type="email"
                autoComplete="username"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="admin@samverse.in"
                className={field}
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="••••••••"
                  className={`${field} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
                >
                  {show ? "Hide" : "Show"}
                </button>
              </div>
            </div>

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
