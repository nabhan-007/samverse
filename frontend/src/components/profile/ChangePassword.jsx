import { useState } from "react";
import api from "../../api/axios";
import { setToken } from "../../api/auth";
import { hasErrors, passwordError } from "../../utils/validation";
import OtpSuccess from "../OtpSuccess";
import PasswordField from "../PasswordField";

const empty = { currentPassword: "", password: "", confirmPassword: "" };

const validate = ({ currentPassword, password, confirmPassword }) => {
  const errors = {};
  if (!currentPassword) errors.currentPassword = "Enter your current password";
  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;
  if (password !== confirmPassword)
    errors.confirmPassword = "Passwords do not match";
  return errors;
};

export default function ChangePassword({ client = api }) {
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);

  const change = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: "" });
    setMessage("");
    setError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");
    const found = validate(form);
    setErrors(found);
    if (hasErrors(found)) return;
    setLoading(true);
    try {
      const { data } = await client.put("/user/change-password", form);
      if (data.token) setToken(data.token);
      setMessage(data.message);
      setForm(empty);
      setErrors({});
      setSuccessOpen(true);
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else setError(err.response?.data?.message || "Could not update password");
    } finally {
      setLoading(false);
    }
  };

  const field = (label, name, placeholder, autoComplete) => (
    <PasswordField
      id={`change-${name}`}
      name={name}
      label={label}
      value={form[name]}
      onChange={change}
      placeholder={placeholder}
      autoComplete={autoComplete}
      error={errors[name]}
    />
  );

  return (
    <>
    <form onSubmit={submit} className="mt-4 space-y-3">
      {field("Current password", "currentPassword", "Your current password", "current-password")}
      {field("New password", "password", "At least 8 characters", "new-password")}
      {field("Confirm new password", "confirmPassword", "Repeat the new password", "new-password")}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-600">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          {message}
        </p>
      )}

      <button
        disabled={loading}
        className="h-11 w-full rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
      >
        {loading ? "Updating..." : "Update password"}
      </button>
    </form>
    {successOpen && (
      <OtpSuccess
        title="Password updated"
        message="Your password was changed successfully."
        buttonLabel="Done"
        onClose={() => {
          setSuccessOpen(false);
          setMessage("");
        }}
      />
    )}
    </>
  );
}
