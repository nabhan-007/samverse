import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/axios";
import AuthLayout from "../components/AuthLayout";
import PasswordField from "../components/PasswordField";
import PhoneField from "../components/PhoneField";
import SsoButtons from "../components/SsoButtons";
import { isPhone } from "../utils/phone";

const empty = { name: "", email: "", phone: "", password: "", confirmPassword: "" };

const validate = (form) => {
  const e = {};

  if (!form.name.trim()) e.name = "Name is required";
  else if (form.name.trim().length < 3)
    e.name = "Name must be at least 3 characters";
  else if (/\d/.test(form.name)) e.name = "Name cannot contain numbers";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
    e.email = "Enter a valid email address";

  if (!isPhone(form.phone))
    e.phone = "Enter a valid 10-digit mobile number";

  if (form.password.length < 8)
    e.password = "Password must be at least 8 characters";
  else if (
    !/[A-Z]/.test(form.password) ||
    !/[a-z]/.test(form.password) ||
    !/\d/.test(form.password)
  )
    e.password = "Use upper case, lower case and a number";

  if (form.confirmPassword !== form.password)
    e.confirmPassword = "Passwords do not match";

  return e;
};

const labelClass =
  "mb-1.5 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600";

const inputClass = (error) =>
  `h-11 w-full rounded-lg border px-3.5 text-[15px] outline-none transition placeholder:text-slate-400 focus:ring-2 ${
    error
      ? "border-red-400 focus:border-red-500 focus:ring-red-100"
      : "border-slate-300 focus:border-brand focus:ring-brand/15"
  }`;

export default function SignUp() {
  const navigate = useNavigate();
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);

  const change = (e) => {
    const next = { ...form, [e.target.name]: e.target.value };
    setForm(next);
    if (errors[e.target.name]) setErrors({ ...errors, [e.target.name]: "" });
  };

  const setField = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: "" }));
  };

  const blur = (e) => {
    const all = validate(form);
    setErrors((prev) => ({ ...prev, [e.target.name]: all[e.target.name] || "" }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setServerError("");

    const found = validate(form);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    setLoading(true);
    try {
      const { data } = await api.post("/user/auth/register", form);
      navigate("/verify-otp", {
        state: { email: form.email, expiresIn: data.data.expiresIn },
      });
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else
        setServerError(
          err.response?.data?.message || "Something went wrong. Try again.",
        );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      wide
      title="Create account"
      subtitle="Join Samverse in less than a minute."
      headline={"Your next Galaxy\nstarts here"}
    >
      <form onSubmit={submit} className="mt-3 space-y-2.5" noValidate>
        {serverError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
            {serverError}
          </p>
        )}

        <div>
          <label htmlFor="name" className={labelClass}>
            Full name
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Rahul Sharma"
            value={form.name}
            onChange={change}
            onBlur={blur}
            aria-invalid={Boolean(errors.name)}
            className={inputClass(errors.name)}
          />
          {errors.name && <p className="mt-1.5 text-xs text-red-600">{errors.name}</p>}
        </div>

        <PhoneField
          id="phone"
          label="Phone number"
          value={form.phone}
          onChange={(digits) => setField("phone", digits)}
          onBlur={() => {
            const all = validate(form);
            setErrors((prev) => ({ ...prev, phone: all.phone || "" }));
          }}
          error={errors.phone}
        />

        <div>
          <label htmlFor="email" className={labelClass}>
            Email address
          </label>
          <input
            id="email"
            name="email"
            autoComplete="email"
            type="email"
            placeholder="name@example.com"
            value={form.email}
            onChange={change}
            onBlur={blur}
            aria-invalid={Boolean(errors.email)}
            className={inputClass(errors.email)}
          />
          {errors.email && <p className="mt-1.5 text-xs text-red-600">{errors.email}</p>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <PasswordField
            id="password"
            name="password"
            label="Password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={form.password}
            onChange={change}
            onBlur={blur}
            error={errors.password}
          />
          <PasswordField
            id="confirmPassword"
            name="confirmPassword"
            label="Confirm password"
            autoComplete="new-password"
            placeholder="Repeat your password"
            value={form.confirmPassword}
            onChange={change}
            onBlur={blur}
            error={errors.confirmPassword}
          />
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500">
          By creating an account you agree to our Terms of Sale and Privacy
          Policy. We'll email you a 6-digit code to verify it.
        </p>

        <button
          disabled={loading}
          className="h-11 w-full rounded-lg bg-brand text-[15px] font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        >
          {loading ? "Creating account..." : "Create Account"}
        </button>
      </form>

      <SsoButtons />

      <p className="mt-3 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link to="/signin" className="font-medium text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
