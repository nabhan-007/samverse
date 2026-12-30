import { useRef, useState } from "react";
import api from "../../api/axios";
import PhoneField from "../PhoneField";
import { isPhone, localPhone } from "../../utils/phone";
import { nameError } from "../../utils/validation";

const blank = {
  name: "",
  label: "Home",
  address: "",
  city: "",
  pin: "",
  phone: "",
  isDefault: false,
};

const IDS = {
  name: "address-name",
  label: "address-label",
  address: "address-address",
  city: "address-city",
  pin: "address-pin",
  phone: "address-phone",
};

const labelCls =
  "mb-1.5 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-700";

const Required = () => (
  <span className="text-red-500" aria-hidden="true">
    {" "}
    *
  </span>
);

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.2 4.2L19 7" />
  </svg>
);

const Spinner = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 animate-spin" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const initialForm = (initial) => ({
  ...blank,
  ...(initial
    ? {
        name: initial.name || "",
        label: initial.label || "Home",
        address: initial.address || "",
        city: initial.city || "",
        pin: initial.pin || "",
        phone: localPhone(initial.phone || ""),
        isDefault: Boolean(initial.isDefault),
      }
    : {}),
});

// The address form on its own (PIN verification included), so the profile
// modal and the checkout page can both render it. onSaved receives the saved
// address; onCancel just closes whatever wraps the form.
export default function AddressForm({ initial, onSaved, onCancel }) {
  const [form, setForm] = useState(() => initialForm(initial));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [checkingPin, setCheckingPin] = useState(false);
  const [pinInfo, setPinInfo] = useState(() =>
    initial?.pin && /^\d{6}$/.test(initial.pin)
      ? { city: initial.city || "", state: initial.state || "" }
      : null,
  );
  const [pinError, setPinError] = useState("");
  const [verifiedPin, setVerifiedPin] = useState(
    /^\d{6}$/.test(initial?.pin || "") ? initial.pin : "",
  );
  const pinSeq = useRef(0);

  const verified = /^\d{6}$/.test(form.pin) && verifiedPin === form.pin;

  const verifyPin = async (raw) => {
    const pin = String(raw || "");
    if (!/^\d{6}$/.test(pin)) {
      setErrors((e) => ({ ...e, pin: "PIN code must be 6 digits" }));
      return false;
    }
    const seq = ++pinSeq.current;
    setCheckingPin(true);
    setPinError("");
    setPinInfo(null);
    setErrors((e) => ({ ...e, pin: "" }));
    try {
      const { data } = await api.get(`/user/pincode/${pin}`);
      if (seq !== pinSeq.current) return false;
      const info = data.data || {};
      setPinInfo(info);
      setVerifiedPin(pin);
      // keep a city the user already typed; fill it only when empty
      setForm((f) => (f.pin === pin && !f.city.trim() ? { ...f, city: info.city || f.city } : f));
      return true;
    } catch (err) {
      if (seq !== pinSeq.current) return false;
      setVerifiedPin("");
      setPinError(err.response?.data?.message || "Could not verify this PIN");
      return false;
    } finally {
      if (seq === pinSeq.current) setCheckingPin(false);
    }
  };

  const change = (e) => {
    const { name, type, checked } = e.target;
    let value = type === "checkbox" ? checked : e.target.value;
    if (name === "pin") value = value.replace(/\D/g, "").slice(0, 6);
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
    setError("");
    if (name === "pin") {
      pinSeq.current += 1;
      setCheckingPin(false);
      setPinError("");
      setPinInfo(null);
      if (value !== verifiedPin) setVerifiedPin("");
      if (/^\d{6}$/.test(value)) void verifyPin(value);
    }
  };

  const validate = (values) => {
    const next = {};
    const name = values.name.trim();
    if (!name) next.name = "Name is required";
    else {
      const nameProblem = nameError(name);
      if (nameProblem) next.name = nameProblem;
    }
    if (values.address.trim().length < 6) next.address = "Enter the full address";
    if (values.city.trim().length < 2) next.city = "City is required";
    if (!/^\d{6}$/.test(values.pin)) next.pin = "PIN code must be 6 digits";
    else if (verifiedPin !== values.pin) next.pin = "Verify your PIN code before saving";
    if (!isPhone(values.phone)) next.phone = "Enter a valid 10-digit mobile number";
    return next;
  };

  const focusField = (name) => {
    const id = IDS[name];
    if (id) document.getElementById(id)?.focus();
  };

  const submit = async (e) => {
    e.preventDefault();
    const nextErrors = validate(form);
    if (Object.keys(nextErrors).length) {
      setErrors((prev) => ({ ...prev, ...nextErrors }));
      focusField(Object.keys(nextErrors)[0]);
      return;
    }
    if (checkingPin || verifiedPin !== form.pin) {
      setError("Verify your PIN code before saving");
      return;
    }
    setSaving(true);
    setError("");
    const payload = {
      name: form.name.trim(),
      label: form.label,
      address: form.address.trim(),
      city: form.city.trim(),
      pin: form.pin,
      phone: form.phone,
      isDefault: form.isDefault,
    };
    try {
      const { data } = initial
        ? await api.put(`/user/addresses/${initial._id}`, payload)
        : await api.post("/user/addresses", payload);
      onSaved(data.data);
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) {
        setErrors((prev) => ({ ...prev, ...fieldErrors }));
        focusField(Object.keys(fieldErrors)[0]);
      } else {
        setError(err.response?.data?.message || "Could not save the address");
      }
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (name, extra = "") =>
    `h-11 w-full rounded-lg border bg-white px-3.5 text-[15px] text-ink outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      errors[name] || (name === "pin" && pinError)
        ? "border-red-400 focus:border-red-500 focus:ring-red-100"
        : "border-slate-300 focus:border-brand focus:ring-brand/15"
    } ${extra}`;

  const fieldError = (name) =>
    errors[name] ? (
      <p id={`${IDS[name]}-error`} className="mt-1.5 text-xs text-red-600">
        {errors[name]}
      </p>
    ) : null;

  const submitDisabled = saving || checkingPin || !verified;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
        <div>
          <label htmlFor={IDS.name} className={labelCls}>
            Full name
            <Required />
          </label>
          <input
            id={IDS.name}
            name="name"
            value={form.name}
            onChange={change}
            autoComplete="name"
            placeholder="Rahul Sharma"
            aria-required="true"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${IDS.name}-error` : undefined}
            className={inputCls("name")}
          />
          {fieldError("name")}
        </div>
        <div>
          <label htmlFor={IDS.label} className={labelCls}>
            Label
          </label>
          <select
            id={IDS.label}
            name="label"
            value={form.label}
            onChange={change}
            className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-[15px] text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
          >
            <option>Home</option>
            <option>Work</option>
            <option>Other</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={IDS.address} className={labelCls}>
          Address
          <Required />
        </label>
        <input
          id={IDS.address}
          name="address"
          value={form.address}
          onChange={change}
          autoComplete="street-address"
          placeholder="House no., street, area"
          aria-required="true"
          aria-invalid={Boolean(errors.address)}
          aria-describedby={errors.address ? `${IDS.address}-error` : undefined}
          className={inputCls("address")}
        />
        {fieldError("address")}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={IDS.city} className={labelCls}>
            City
            <Required />
          </label>
          <input
            id={IDS.city}
            name="city"
            value={form.city}
            onChange={change}
            autoComplete="address-level2"
            placeholder="Kozhikode"
            aria-required="true"
            aria-invalid={Boolean(errors.city)}
            aria-describedby={errors.city ? `${IDS.city}-error` : undefined}
            className={inputCls("city")}
          />
          {fieldError("city")}
        </div>
        <div>
          <label htmlFor={IDS.pin} className={labelCls}>
            PIN code
            <Required />
          </label>
          <div className="flex gap-2">
            <input
              id={IDS.pin}
              name="pin"
              value={form.pin}
              onChange={change}
              placeholder="673001"
              inputMode="numeric"
              autoComplete="postal-code"
              pattern="[0-9]*"
              maxLength={6}
              aria-required="true"
              aria-invalid={Boolean(errors.pin || pinError)}
              aria-describedby="address-pin-status"
              className={inputCls("pin", "flex-1")}
            />
            <button
              type="button"
              onClick={() => verifyPin(form.pin)}
              disabled={checkingPin || form.pin.length !== 6 || verified}
              className={`inline-flex h-11 min-w-[104px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition disabled:cursor-not-allowed ${
                verified
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 disabled:opacity-100"
                  : "border-brand text-brand hover:bg-brand/5 disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-transparent"
              }`}
            >
              {checkingPin ? (
                <>
                  <Spinner /> Checking…
                </>
              ) : verified ? (
                <>
                  <CheckIcon /> Verified
                </>
              ) : (
                "Verify"
              )}
            </button>
          </div>
          <p
            id="address-pin-status"
            aria-live="polite"
            className="mt-1.5 flex min-h-4 items-start gap-1.5 text-xs"
          >
            {checkingPin ? (
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Spinner /> Checking PIN code…
              </span>
            ) : verified ? (
              <span className="inline-flex items-start gap-1 text-emerald-700">
                <span className="mt-0.5">
                  <CheckIcon />
                </span>
                {[pinInfo?.city, pinInfo?.state].filter(Boolean).join(", ") || "PIN verified"}
              </span>
            ) : errors.pin ? (
              <span className="text-red-600">{errors.pin}</span>
            ) : pinError ? (
              <span className="text-red-600">{pinError}</span>
            ) : (
              <span className="text-slate-400">
                {form.pin.length === 6 ? "Verify this PIN code." : "6 digits, verified automatically."}
              </span>
            )}
          </p>
        </div>
      </div>

      <PhoneField
        id={IDS.phone}
        label={
          <>
            Phone number
            <Required />
          </>
        }
        labelClassName={labelCls}
        value={form.phone}
        autoComplete="tel"
        onChange={(digits) => {
          setForm((prev) => ({ ...prev, phone: digits }));
          setErrors((prev) => ({ ...prev, phone: "" }));
          setError("");
        }}
        error={errors.phone}
      />

      <label
        htmlFor="address-default"
        className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-brand/40"
      >
        <input
          id="address-default"
          type="checkbox"
          name="isDefault"
          checked={form.isDefault}
          onChange={change}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-brand"
        />
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-800">
            Set as my default address
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">
            Used automatically at checkout. You can change this anytime.
          </span>
        </span>
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600"
        >
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="h-11 rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 sm:order-2"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitDisabled}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60 sm:order-1"
        >
          {saving ? (
            <>
              <Spinner /> Saving…
            </>
          ) : initial ? (
            "Save changes"
          ) : (
            "Add address"
          )}
        </button>
      </div>
    </form>
  );
}
