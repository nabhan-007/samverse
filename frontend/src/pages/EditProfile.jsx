import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios";
import { clearAuth, getUser, getToken, setAuth } from "../api/auth";
import ChangeEmail from "../components/profile/ChangeEmail";
import ChangePassword from "../components/profile/ChangePassword";
import PhoneField from "../components/PhoneField";
import SettingsNav from "../components/profile/SettingsNav";
import { localPhone } from "../utils/phone";
import scrollToHash from "../utils/scrollToHash";
import { hasErrors, profileErrors } from "../utils/validation";

export default function EditProfile() {
  const navigate = useNavigate();
  const location = useLocation();

  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!getUser()) return;
    let alive = true;
    api
      .get("/user/profile")
      .then(({ data }) => {
        if (!alive) return;
        setProfile(data.data);
        setForm({ name: data.data.name, phone: localPhone(data.data.phone) });
      })
      .catch((err) => {
        if (!alive) return;
        if (err.response?.status === 401) {
          clearAuth();
          navigate("/signin");
        } else {
          setLoadError(err.response?.data?.message || "Could not load your profile");
        }
      });
    return () => {
      alive = false;
    };
  }, [navigate, reload]);

  useEffect(() => {
    scrollToHash(location.hash);
  }, [location.hash, profile]);

  if (!getUser()) return <Navigate to="/signin" replace />;
  if (!profile) {
    return (
      <section className="flex flex-1 bg-[#f4f7fd] px-4 py-6 md:px-12 md:py-8">
        <div className="mx-auto w-full max-w-[1120px]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            <Link to="/" className="hover:text-brand">
              Home
            </Link>{" "}
            ›{" "}
            <Link to="/profile" className="hover:text-brand">
              Profile
            </Link>{" "}
            › <span className="text-slate-700">Edit</span>
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
            Edit profile
          </h1>
          {loadError ? (
            <div
              role="alert"
              className="mx-auto mt-8 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm"
            >
              <p className="text-sm text-red-600">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoadError("");
                  setReload((n) => n + 1);
                }}
                className="mt-4 h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-[280px_1fr]">
              <div className="hidden h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:block" aria-hidden="true" />
              <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" aria-hidden="true" />
              <span className="sr-only" role="status" aria-live="polite">
                Loading your profile…
              </span>
            </div>
          )}
        </div>
      </section>
    );
  }

  const save = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    const found = profileErrors(form);
    setErrors(found);
    if (hasErrors(found)) return;
    setBusy(true);
    try {
      const { data } = await api.put("/user/profile", form);
      setAuth(getToken(), data.data);
      setProfile(data.data);
      setNotice("Profile updated");
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else setError(err.response?.data?.message || "Could not save your profile");
    } finally {
      setBusy(false);
    }
  };

  const dirty = form.name !== profile.name || form.phone !== localPhone(profile.phone);
  const cancel = (event) => {
    if (!dirty) return;
    event.preventDefault();
    if (window.confirm("Discard your unsaved changes?")) navigate("/profile");
  };

  const label = "mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600";
  const input = (name) =>
    `h-11 w-full rounded-lg border px-3.5 text-[15px] outline-none transition focus:ring-2 ${
      errors[name]
        ? "border-red-400 focus:border-red-500 focus:ring-red-100"
        : "border-slate-300 focus:border-brand focus:ring-brand/15"
    }`;

  return (
    <section className="flex-1 bg-[#f4f7fd] px-4 py-6 md:px-12 md:py-8">
      <div className="mx-auto w-full max-w-[1120px]">
        <nav
          aria-label="Breadcrumb"
          className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500"
        >
          <Link to="/" className="hover:text-brand">
            Home
          </Link>{" "}
          ›{" "}
          <Link to="/profile" className="hover:text-brand">
            Profile
          </Link>{" "}
          › <span className="text-slate-700">Edit</span>
        </nav>

        <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
            Edit profile
          </h1>
          <div className="flex flex-wrap gap-2.5 sm:gap-3">
            <Link
              to="/profile"
              onClick={cancel}
              className="grid h-11 place-items-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-600 transition hover:border-slate-400"
            >
              Cancel
            </Link>
            <button
              type="submit"
              form="profile-form"
              disabled={busy}
              className="h-11 rounded-lg bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              {busy ? "Saving..." : "Save Profile Changes"}
            </button>
          </div>
        </div>

        {(notice || error) && (
          <p
            role={error ? "alert" : "status"}
            className={`mt-4 rounded-lg px-4 py-2.5 text-sm ${
              error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {error || notice}
          </p>
        )}

        <div className="mt-5 grid items-start gap-6 lg:grid-cols-[280px_1fr]">
          <SettingsNav
            profile={profile}
            onSignOut={() => {
              api.post("/user/auth/logout").catch(() => {});
              clearAuth();
              navigate("/");
            }}
          />
          <div className="min-w-0 space-y-5">
        <div id="personal" className="scroll-mt-[122px] rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              Edit personal information
            </h2>
            <p className="text-xs text-slate-500">
              Changes apply everywhere you are signed in
            </p>
          </div>

          <form id="profile-form" onSubmit={save} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="name" className={label}>
                  Full name
                </label>
                <input
                  id="name"
                  value={form.name}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    setErrors({ ...errors, name: "" });
                  }}
                  autoComplete="name"
                  placeholder="Rahul Sharma"
                  className={input("name")}
                />
                {errors.name && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.name}</p>
                )}
              </div>

              <PhoneField
                id="phone"
                label="Phone number"
                labelClassName={label}
                value={form.phone}
                onChange={(digits) => {
                  setForm({ ...form, phone: digits });
                  setErrors({ ...errors, phone: "" });
                }}
                error={errors.phone}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  Current registered email
                </p>
                <p className="truncate text-[15px] text-slate-800">
                  {profile.email}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                {profile.emailVerified ? "Verified" : "Unverified"}
              </span>
            </div>
          </form>
        </div>

        <div id="email" className="scroll-mt-[122px] rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-bold text-slate-900">Change email</h2>
          <p className="text-sm text-slate-500">
            A 6-digit code goes to the new address before it replaces the old one.
          </p>
          <ChangeEmail
            currentEmail={profile.email}
            onChanged={(updated) => {
              setProfile(updated);
              setAuth(getToken(), updated);
              setNotice("Email updated");
            }}
          />
        </div>

        <div id="password" className="scroll-mt-[122px] rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-bold text-slate-900">Security settings</h2>
          <p className="text-sm text-slate-500">
            Use upper case, lower case and a number.
          </p>
          <ChangePassword />
        </div>
          </div>
        </div>
      </div>
    </section>
  );
}
