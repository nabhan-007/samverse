import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/axios";
import AuthLayout from "../components/AuthLayout";
import PasswordField from "../components/PasswordField";
import PhoneField from "../components/PhoneField";
import SsoButtons from "../components/SsoButtons";
import { rupees } from "../utils/money";
import { isPhone } from "../utils/phone";
import safeNext from "../utils/safeNext";
import { emailError, nameError, passwordError } from "../utils/validation";

const empty = { name: "", email: "", phone: "", password: "", confirmPassword: "", referral: "" };

const validate = (form) => {
  const e = {};

  if (!form.name.trim()) e.name = "Name is required";
  else {
    const nameProblem = nameError(form.name);
    if (nameProblem) e.name = nameProblem;
  }

  const mail = emailError(form.email);
  if (mail) e.email = mail;

  if (!isPhone(form.phone))
    e.phone = "Enter a valid 10-digit mobile number";

  const pwError = passwordError(form.password);
  if (pwError) e.password = pwError;

  if (form.confirmPassword !== form.password)
    e.confirmPassword = "Passwords do not match";

  return e;
};

const labelClass =
  "mb-1.5 block text-[13px] font-semibold text-slate-700";

const inputClass = (error) =>
  `h-11 w-full rounded-lg border px-3.5 text-[15px] outline-none transition placeholder:text-slate-400 focus:ring-2 ${
    error
      ? "border-red-400 focus:border-red-500 focus:ring-red-100"
      : "border-slate-300 focus:border-brand focus:ring-brand/15"
  }`;

export default function SignUp() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const signinTo =
    next !== "/" ? `/signin?next=${encodeURIComponent(next)}` : "/signin";
  const referralParam = (params.get("ref") || params.get("code") || "").trim();
  const [form, setForm] = useState(() => ({ ...empty, referral: referralParam }));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const [referralOffer, setReferralOffer] = useState(null);
  const [referralError, setReferralError] = useState("");

  const referralInput = form.referral.trim();

  // Resolve both the ?ref= link value and a manually typed code before signup
  // so typos and expired offers show a warning instead of vanishing silently.
  useEffect(() => {
    if (!referralInput) return undefined;
    let alive = true;
    const id = setTimeout(() => {
      api
        .get(`/user/auth/referral/${encodeURIComponent(referralInput)}`)
        .then(({ data }) => {
          if (!alive) return;
          setReferralOffer(data.data);
          setReferralError("");
        })
        .catch((err) => {
          if (!alive) return;
          setReferralOffer(null);
          setReferralError(err.response?.data?.message || "Referral offer not found");
        });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [referralInput]);

  const change = (e) => {
    const nextForm = { ...form, [e.target.name]: e.target.value };
    setForm(nextForm);
    if (errors[e.target.name]) setErrors({ ...errors, [e.target.name]: "" });
    if (e.target.name === "referral") {
      setReferralOffer(null);
      setReferralError("");
    }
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
      const { data } = await api.post("/user/auth/register", {
        ...form,
        referral: form.referral.trim(),
      });
      navigate("/verify-otp", {
        state: { email: form.email, expiresIn: data.data.expiresIn, next },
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
      title="Create Account"
      subtitle="Enter your details to create your premium account."
      headline="Join Samverse"
      subheadline="Unlock premium support, exclusive offers, and a seamless shopping experience for your Galaxy universe."
    >
      <form onSubmit={submit} className="mt-6 space-y-3" noValidate>
        {serverError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
            {serverError}
          </p>
        )}

        <div>
          <label htmlFor="name" className={labelClass}>
            Full Name
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="e.g. Rahul Sharma"
            value={form.name}
            onChange={change}
            onBlur={blur}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "name-error" : undefined}
            className={inputClass(errors.name)}
          />
          {errors.name && (
            <p id="name-error" className="mt-1.5 text-xs text-red-600">
              {errors.name}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="email" className={labelClass}>
            Email
          </label>
          <input
            id="email"
            name="email"
            autoComplete="email"
            type="email"
            inputMode="email"
            placeholder="name@example.com"
            value={form.email}
            onChange={change}
            onBlur={blur}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "email-error" : undefined}
            className={inputClass(errors.email)}
          />
          {errors.email && (
            <p id="email-error" className="mt-1.5 text-xs text-red-600">
              {errors.email}
            </p>
          )}
        </div>

        <PhoneField
          id="phone"
          label="Phone Number"
          labelClassName={labelClass}
          placeholder="98765 43210"
          value={form.phone}
          onChange={(digits) => setField("phone", digits)}
          onBlur={() => {
            const all = validate(form);
            setErrors((prev) => ({ ...prev, phone: all.phone || "" }));
          }}
          error={errors.phone}
        />

        <PasswordField
          id="password"
          name="password"
          label="Password"
          labelClassName={labelClass}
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
          label="Confirm Password"
          labelClassName={labelClass}
          autoComplete="new-password"
          placeholder="Repeat your password"
          value={form.confirmPassword}
          onChange={change}
          onBlur={blur}
          error={errors.confirmPassword}
        />

        <div>
          <label htmlFor="referral" className={labelClass}>
            Referral code
          </label>
          <input
            id="referral"
            name="referral"
            placeholder="Optional — enter a friend's referral code"
            value={form.referral}
            onChange={change}
            className={inputClass("")}
          />
          {referralOffer && (
            <div
              role="status"
              className="mt-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700"
            >
              <p>
                Referral applied: <strong>{referralOffer.title}</strong> - get{" "}
                {rupees(referralOffer.value)} in your wallet after your first order is delivered
                and its return window closes.
              </p>
              <p className="mt-1 text-emerald-700/80">
                Referral rewards apply to email signup only.
              </p>
            </div>
          )}
          {referralError && (
            <p role="status" className="mt-1.5 text-xs text-amber-700">
              {referralError}
            </p>
          )}
        </div>

        <button
          disabled={loading}
          className="h-11 w-full rounded-lg bg-brand text-[15px] font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        >
          {loading ? "Creating account..." : "Create Account"}
        </button>
      </form>

      <SsoButtons action="Sign up" next={next} />

      <p className="mt-4 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link to={signinTo} className="font-medium text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
