import { useState } from "react";
import { formatLocalPhone, parsePhoneInput } from "../utils/phone";

export default function PhoneField({
  id,
  name = "phone",
  label,
  labelClassName = "mb-1.5 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600",
  value,
  onChange,
  onBlur,
  error,
  autoComplete = "tel",
  placeholder = "98765 43210",
}) {
  const [foreign, setForeign] = useState(false);
  const inputId = id || name;
  const shownError = error || (foreign ? "Only Indian (+91) numbers are accepted" : "");

  const handleChange = (event) => {
    const { digits, foreign: isForeign } = parsePhoneInput(event.target.value);
    setForeign(isForeign);
    onChange?.(digits);
  };

  return (
    <div>
      {label && (
        <label htmlFor={inputId} className={labelClassName}>
          {label}
        </label>
      )}
      <div
        className={`flex h-11 w-full overflow-hidden rounded-lg border bg-white transition focus-within:ring-2 ${
          shownError
            ? "border-red-400 focus-within:border-red-500 focus-within:ring-red-100"
            : "border-slate-300 focus-within:border-brand focus-within:ring-brand/15"
        }`}
      >
        <span
          className="flex shrink-0 items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-600"
          title="Only Indian numbers (+91) are accepted"
        >
          +91
        </span>
        <input
          id={inputId}
          name={name}
          type="tel"
          inputMode="numeric"
          autoComplete={autoComplete}
          value={formatLocalPhone(value)}
          onChange={handleChange}
          onBlur={onBlur}
          placeholder={placeholder}
          aria-invalid={Boolean(shownError)}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] text-ink outline-none placeholder:text-slate-400"
        />
      </div>
      {shownError && <p className="mt-1.5 text-xs text-red-600">{shownError}</p>}
    </div>
  );
}
