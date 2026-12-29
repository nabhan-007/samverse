import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios";
import useAuth, { setAuth } from "../api/auth";
import { mergeGuestCart } from "../api/cart";
import AuthLayout from "../components/AuthLayout";
import OtpInput from "../components/OtpInput";
import PasswordField from "../components/PasswordField";
import OtpSuccess from "../components/OtpSuccess";
import useCountdown, { clock } from "../hooks/useCountdown";
import { passwordError } from "../utils/validation";

export default function ResetPassword() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const email = state?.email;

  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [done, setDone] = useState(false);
  const [left, reset] = useCountdown(state?.expiresIn ?? 120);
  const user = useAuth();

  if (!email) return <Navigate to="/forgot-password" replace />;
  if (!done && user) return <Navigate to="/" replace />;

  const expired = left <= 0;
  const actionLabel = verified
    ? loading
      ? "Updating..."
      : "Update password"
    : loading
      ? "Checking..."
      : "Verify code";

  const submit = async (e) => {
    e.preventDefault();
    const code = digits.join("");
    const found = {};

    if (code.length !== 6) found.code = "Enter the 6-digit code";
    if (verified) {
      const pwError = passwordError(password);
      if (pwError) found.password = pwError;
      if (confirmPassword !== password)
        found.confirmPassword = "Passwords do not match";
    }

    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setLoading(true);
    setServerError("");
    try {
      // Step 1 proves the code without spending it; step 2 spends it.
      if (!verified) {
        await api.post("/user/auth/verify-reset-code", { email, code });
        setVerified(true);
        return;
      }

      const { data } = await api.post("/user/auth/newpassword", {
        email,
        code,
        password,
        confirmPassword,
      });
      setAuth(data.token, data.user);
      // done first: the signed-in guard must not clip the success screen while
      // the guest cart merges.
      setDone(true);
      await mergeGuestCart();
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else
        setServerError(
          err.response?.data?.message || "Could not reset the password",
        );
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setServerError("");
    setInfo("");
    try {
      const { data } = await api.post("/user/auth/forgotpassword", { email });
      reset(data.data.expiresIn);
      setDigits(["", "", "", "", "", ""]);
      setVerified(false);
      setInfo("A new code is on its way.");
    } catch (err) {
      setServerError(err.response?.data?.message || "Could not resend the code");
    } finally {
      setResending(false);
    }
  };

  if (done) {
    return (
      <AuthLayout
        title="Password updated"
        subtitle="You are signed in with your new password."
        headline={"Set a new\npassword"}
      >
        <div className="mt-10">
          <OtpSuccess
            title="All done"
            message="Your password has been changed. Taking you home in a few seconds."
            onDone={() => navigate("/", { replace: true })}
          />
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Set a new password"
      subtitle={`Enter the code we sent to ${email}`}
      headline={"Set a new\npassword"}
    >
      <form onSubmit={submit} className="mt-5" noValidate>
        <OtpInput
          value={digits}
          onChange={(next) => {
            setDigits(next);
            setVerified(false);
            setErrors({ ...errors, code: "" });
          }}
          invalid={Boolean(errors.code)}
          describedBy={
            [
              errors.code && "reset-code-error",
              serverError && "reset-error",
              info && "reset-info",
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
        />
        {errors.code && (
          <p
            id="reset-code-error"
            role="alert"
            className="mt-2 text-center text-xs text-red-600"
          >
            {errors.code}
          </p>
        )}

        <div className="mt-4 flex items-center justify-center gap-2 text-sm">
          <span className={expired ? "text-red-600" : "text-slate-500"}>
            {expired ? "Code expired" : `Expires in ${clock(left)}`}
          </span>
          <span className="text-slate-300">·</span>
          <button
            type="button"
            onClick={resend}
            disabled={resending || !expired}
            className="font-medium text-brand hover:underline disabled:text-slate-400 disabled:no-underline"
          >
            {resending ? "Sending..." : "Resend code"}
          </button>
        </div>

        {verified && (
          <p
            role="status"
            className="mt-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-center text-sm text-emerald-700"
          >
            Code verified. Pick a new password.
          </p>
        )}

        {verified && (
          <div className="mt-5 space-y-3">
            <PasswordField
              id="reset-password"
              name="password"
              label="New password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors({ ...errors, password: "" });
              }}
              placeholder="At least 8 characters"
              error={errors.password}
            />
            <PasswordField
              id="reset-confirm"
              name="confirmPassword"
              label="Confirm password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setErrors({ ...errors, confirmPassword: "" });
              }}
              placeholder="Repeat your password"
              error={errors.confirmPassword}
            />
          </div>
        )}

        {serverError && (
          <p
            id="reset-error"
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-center text-sm text-red-600"
          >
            {serverError}
          </p>
        )}
        {info && (
          <p
            id="reset-info"
            role="status"
            className="mt-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-center text-sm text-emerald-700"
          >
            {info}
          </p>
        )}

        <button
          disabled={loading}
          className="mt-5 h-11 w-full rounded-lg bg-brand text-[15px] font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        >
          {actionLabel}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-600">
        Wrong email?{" "}
        <Link
          to="/forgot-password"
          className="font-medium text-brand hover:underline"
        >
          Start over
        </Link>
      </p>
    </AuthLayout>
  );
}
