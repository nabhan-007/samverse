import { useState } from "react";
import api from "../../api/axios";
import OtpInput from "../OtpInput";
import PasswordField from "../PasswordField";
import { emailError } from "../../utils/validation";

export default function ChangeEmail({ currentEmail, onChanged, client = api }) {
  const [step, setStep] = useState("idle");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  const reset = () => {
    setStep("idle");
    setEmail("");
    setPassword("");
    setDigits(["", "", "", "", "", ""]);
    setError("");
    setInfo("");
  };

  const sendCode = async (e) => {
    e.preventDefault();
    const emailProblem = emailError(email);
    if (emailProblem) {
      setError(emailProblem);
      return;
    }
    if (!password) {
      setError("Enter your current password");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await client.post("/user/email-change", { email, currentPassword: password });
      setStep("verify");
      setInfo(`We sent a 6-digit code to ${email}`);
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      setError(
        fieldErrors
          ? Object.values(fieldErrors)[0]
          : err.response?.data?.message || "Could not send the code",
      );
    } finally {
      setLoading(false);
    }
  };

  const confirm = async (e) => {
    e.preventDefault();
    const code = digits.join("");
    if (code.length !== 6) {
      setError("Enter all 6 digits");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const { data } = await client.post("/user/email-change/verify", {
        email,
        code,
        currentPassword: password,
      });
      onChanged(data.data);
      reset();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update the email");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
            Current email
          </p>
          <p className="truncate text-[15px] text-slate-800">{currentEmail}</p>
        </div>
        {step === "idle" && (
          <button
            onClick={() => setStep("email")}
            className="shrink-0 rounded-lg border border-brand px-4 py-2 text-sm font-medium text-brand hover:bg-brand/5"
          >
            Change
          </button>
        )}
      </div>

      {step === "email" && (
        <form onSubmit={sendCode} noValidate className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="email-change-new"
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600"
            >
              New email address
            </label>
            <input
              id="email-change-new"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError("");
              }}
              placeholder="new@example.com"
              className="h-11 w-full rounded-lg border border-slate-300 px-3.5 text-[15px] outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
          </div>
          <PasswordField
            id="email-change-password"
            label="Current password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            placeholder="Your current password"
          />
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-3">
            <button
              disabled={loading}
              className="h-11 flex-1 rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              {loading ? "Sending..." : "Send code"}
            </button>
            <button
              type="button"
              onClick={reset}
              className="h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-600"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {step === "verify" && (
        <form onSubmit={confirm} className="mt-4 space-y-3">
          <p role="status" className="text-sm text-slate-600">{info}</p>
          <OtpInput
            value={digits}
            onChange={(next) => {
              setDigits(next);
              setError("");
            }}
            invalid={Boolean(error)}
          />
          {error && (
            <p role="alert" className="text-center text-xs text-red-600">{error}</p>
          )}
          <div className="flex gap-3">
            <button
              disabled={loading}
              className="h-11 flex-1 rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              {loading ? "Verifying..." : "Confirm new email"}
            </button>
            <button
              type="button"
              onClick={reset}
              className="h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-600"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
