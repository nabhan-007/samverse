import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios";
import { clearAuth, getUser, getToken, setAuth } from "../api/auth";
import ChangeEmail from "../components/profile/ChangeEmail";
import ChangePassword from "../components/profile/ChangePassword";
import SettingsNav from "../components/profile/SettingsNav";
import PageLoader from "../components/PageLoader";
import { localPhone } from "../utils/phone";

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
    if (location.hash) {
      document.querySelector(location.hash)?.scrollIntoView({ behavior: "smooth" });
    }
  }, [location.hash, profile]);

  if (!getUser()) return <Navigate to="/signin" replace />;
  if (!profile) {
    return (
      <section className="flex flex-1 items-center justify-center bg-[#f4f7fd] px-4 py-16">
        {loadError ? (
          <div role="alert" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center">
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
          <PageLoader label="Loading your profile" className="py-2" />
        )}
      </section>
    );
  }

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setErrors({});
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

  const label = "mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600";
  const input = (name) =>
    `h-11 w-full rounded-lg border px-3.5 text-[15px] outline-none transition focus:ring-2 ${
      errors[name]
        ? "border-red-400 focus:border-red-500 focus:ring-red-100"
        : "border-slate-300 focus:border-brand focus:ring-brand/15"
    }`;

  return (
    <section className="flex-1 bg-[#f4f7fd] px-4 py-6 md:px-12 md:py-8">
      <div className="mx-auto w-full max-w-[1000px]">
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

        <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
            My Profile
          </h1>
          <div className="flex gap-3">
            <Link
              to="/profile"
              className="grid h-11 place-items-center rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-600 transition hover:bg-white"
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
            active="edit"
            onSignOut={() => {
              api.post("/user/auth/logout").catch(() => {});
              clearAuth();
              navigate("/");
            }}
          />
          <div className="min-w-0 space-y-6">
        <div id="personal" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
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
                  placeholder="Rahul Sharma"
                  className={input("name")}
                />
                {errors.name && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.name}</p>
                )}
              </div>

              <div>
                <label htmlFor="phone" className={label}>
                  Phone number
                </label>
                <input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => {
                    setForm({ ...form, phone: e.target.value });
                    setErrors({ ...errors, phone: "" });
                  }}
                  placeholder="98765 43210"
                  className={input("phone")}
                />
                {errors.phone && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.phone}</p>
                )}
              </div>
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

        <div id="email" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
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

        <div id="password" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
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
