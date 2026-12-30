import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios";
import { clearAuth, getUser, getToken, setAuth } from "../api/auth";
import Avatar from "../components/Avatar";
import AddressModal from "../components/profile/AddressModal";
import SettingsNav from "../components/profile/SettingsNav";
import { formatPhone } from "../utils/phone";
import scrollToHash from "../utils/scrollToHash";

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.2 4.2L19 7" />
  </svg>
);

const ChevronIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 6 6 6-6 6" />
  </svg>
);

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const OrdersIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 2.5h12a1.5 1.5 0 0 1 1.5 1.5v16L16 17.5l-4 2.5-4-2.5L4.5 20V4A1.5 1.5 0 0 1 6 2.5Z" />
    <path d="M8.5 8h7M8.5 12h7" />
  </svg>
);

const HeartIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
  </svg>
);

const TagIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
    <circle cx="7.5" cy="7.5" r="1.2" />
  </svg>
);

const AlertIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5h.01" />
  </svg>
);

const WalletIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9Z" />
    <path d="M16 12h5M16 12a1.5 1.5 0 0 0 0 3h5" />
  </svg>
);

const QUICK_LINKS = [
  { to: "/orders", label: "My orders", hint: "Track orders and invoices", Icon: OrdersIcon },
  { to: "/wallet", label: "My wallet", hint: "Balance and refunds", Icon: WalletIcon },
  { to: "/wishlist", label: "My wishlist", hint: "Products you saved", Icon: HeartIcon },
  { to: "/coupons", label: "Offers", hint: "Live coupon codes", Icon: TagIcon },
];

function ProfileSkeleton() {
  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[280px_1fr]">
      <div className="hidden rounded-2xl border border-slate-200 bg-white p-4 lg:block" aria-hidden="true">
        <div className="flex items-center gap-3 px-1">
          <div className="h-11 w-11 animate-pulse rounded-full bg-slate-200" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-3/4 animate-pulse rounded bg-slate-200" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
        <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="h-9 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      </div>
      <div className="space-y-5" aria-hidden="true">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-20 animate-pulse bg-slate-200 sm:h-24" />
          <div className="flex items-end gap-4 px-5 pb-5 md:px-6">
            <div className="-mt-10 h-20 w-20 animate-pulse rounded-full border-4 border-white bg-slate-200 sm:-mt-12 sm:h-24 sm:w-24" />
            <div className="flex-1 space-y-2 pb-1">
              <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
              <div className="h-3 w-56 max-w-full animate-pulse rounded bg-slate-100" />
            </div>
          </div>
        </div>
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        Loading your profile…
      </span>
    </div>
  );
}

export default function Profile() {
  const navigate = useNavigate();
  const location = useLocation();
  const fileRef = useRef(null);

  const [profile, setProfile] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [addressError, setAddressError] = useState("");
  const [reload, setReload] = useState(0);

  const load = async () => {
    const [p, a] = await Promise.allSettled([
      api.get("/user/profile"),
      api.get("/user/addresses"),
    ]);
    if (p.status === "fulfilled") {
      setProfile(p.value.data.data);
    } else if (p.reason?.response?.status === 401) {
      return p.reason;
    } else {
      setLoadError(p.reason?.response?.data?.message || "Could not load your profile");
    }
    if (a.status === "fulfilled") {
      setAddresses(a.value.data.data);
      setAddressError("");
    } else if (a.reason?.response?.status === 401) {
      return a.reason;
    } else {
      setAddressError(a.reason?.response?.data?.message || "Could not load your addresses");
    }
    return null;
  };

  const retryLoad = async () => {
    const authError = await load();
    if (!authError) return;
    clearAuth();
    navigate("/signin");
  };

  useEffect(() => {
    if (!getUser()) return;
    let alive = true;
    (async () => {
      const authError = await load();
      if (!alive || !authError) return;
      clearAuth();
      navigate("/signin");
    })();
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
      <section className="flex-1 bg-[#f4f7fd] px-4 py-6 md:px-12 md:py-8">
        <div className="mx-auto w-full max-w-[1120px]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            <Link to="/" className="hover:text-brand">
              Home
            </Link>{" "}
            › <span className="text-slate-700">My Profile</span>
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
            My Profile
          </h1>
          {loadError ? (
            <div
              role="alert"
              className="mx-auto mt-8 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm"
            >
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-red-50 text-red-500">
                <AlertIcon />
              </span>
              <p className="mt-3 text-sm text-red-600">{loadError}</p>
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
            <ProfileSkeleton />
          )}
        </div>
      </section>
    );
  }

  const uploadAvatar = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.append("avatar", file);
      const { data } = await api.post("/user/profile/avatar", body);
      setProfile(data.data);
      setAuth(getToken(), { ...getUser(), avatar: data.data.avatar });
      setNotice("Photo updated");
    } catch (err) {
      setError(err.response?.data?.message || "Could not upload the photo");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  const removeAddress = async (id) => {
    setBusy(true);
    setError("");
    try {
      await api.delete(`/user/addresses/${id}`);
      setConfirmId(null);
      setAddresses((list) => list.filter((a) => a._id !== id));
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not remove the address");
    } finally {
      setBusy(false);
    }
  };

  const makeDefault = async (address) => {
    setBusy(true);
    try {
      await api.put(`/user/addresses/${address._id}`, {
        ...address,
        isDefault: true,
      });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update the address");
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => {
    // Best effort, like the header: end the server session and its cookie,
    // then clear the local session either way.
    api.post("/user/auth/logout").catch(() => {});
    clearAuth();
    navigate("/");
  };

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
          › <span className="text-slate-700">My Profile</span>
        </nav>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
          My Profile
        </h1>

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
          <SettingsNav profile={profile} onSignOut={signOut} />

          <div className="min-w-0 space-y-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div
                className="h-20 bg-gradient-to-r from-brand via-[#2f5ae8] to-[#6f8ff5] sm:h-24"
                aria-hidden="true"
              />
              <div className="px-5 pb-5 md:px-6 md:pb-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={busy}
                      aria-label="Change profile photo"
                      title="Change photo"
                      className="group relative -mt-10 h-20 w-20 shrink-0 overflow-hidden rounded-full border-4 border-white bg-slate-200 shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:-mt-12 sm:h-24 sm:w-24"
                    >
                      <Avatar
                        url={profile.avatar}
                        name={profile.name}
                        className="h-full w-full"
                        textClassName="text-2xl"
                      />
                      <span className="absolute inset-0 hidden place-items-center bg-slate-900/55 text-[11px] font-semibold text-white group-hover:grid group-focus-visible:grid">
                        {busy ? "Uploading…" : "Change photo"}
                      </span>
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={uploadAvatar}
                      className="hidden"
                    />

                    <div className="min-w-0 flex-1 sm:pb-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold text-slate-900 md:text-2xl">
                          {profile.name}
                        </h2>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            profile.emailVerified
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {profile.emailVerified && <CheckIcon />}
                          {profile.emailVerified ? "Verified" : "Unverified"}
                        </span>
                      </div>
                      <p className="mt-1 break-all text-sm text-slate-600">
                        {profile.email}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                        <span>{profile.phone ? formatPhone(profile.phone) : "No phone added"}</span>
                        <span>
                          Member since{" "}
                          {new Date(profile.createdAt).toLocaleDateString("en-IN", {
                            month: "long",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Link
                    to="/profile/edit"
                    className="grid h-10 shrink-0 place-items-center rounded-lg border border-brand px-5 text-sm font-semibold text-brand transition hover:bg-brand/5"
                  >
                    Edit Profile
                  </Link>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {QUICK_LINKS.map(({ to, label, hint, Icon }) => (
                <Link
                  key={to}
                  to={to}
                  className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-brand/40 hover:shadow-md"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                    <Icon />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 group-hover:text-brand">
                      {label}
                    </span>
                    <span className="block truncate text-xs text-slate-500">{hint}</span>
                  </span>
                  <span className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand">
                    <ChevronIcon />
                  </span>
                </Link>
              ))}
            </div>

            <div
              id="addresses"
              className="scroll-mt-[122px] rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Saved addresses</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {addressError
                      ? "Addresses could not be loaded"
                      : `${addresses.length} saved · used at checkout`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModal({ initial: null })}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark"
                >
                  <PlusIcon /> Add address
                </button>
              </div>

              {addressError ? (
                <div
                  role="alert"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <AlertIcon />
                    {addressError}
                  </span>
                  <button
                    type="button"
                    onClick={() => retryLoad()}
                    className="font-semibold underline hover:text-red-800"
                  >
                    Retry
                  </button>
                </div>
              ) : addresses.length === 0 ? (
                <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-4 py-8 text-center">
                  <svg viewBox="0 0 24 24" className="h-8 w-8 text-slate-300" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
                    <circle cx="12" cy="10" r="2.6" />
                  </svg>
                  <p className="mt-2 text-sm font-semibold text-slate-700">No addresses yet</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Add one to speed up checkout.
                  </p>
                </div>
              ) : (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {addresses.map((address) => (
                    <article
                      key={address._id}
                      className={`flex flex-col rounded-xl border p-4 transition ${
                        address.isDefault
                          ? "border-brand/30 bg-brand/[0.02]"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          {address.label || "Home"}
                        </span>
                        {address.isDefault && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand">
                            <CheckIcon /> Default
                          </span>
                        )}
                      </div>
                      <p className="mt-3 text-sm font-semibold text-slate-900">
                        {address.name}
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">
                        {address.address}, {address.city}
                        {address.state ? `, ${address.state}` : ""} {address.pin}
                      </p>
                      {address.phone && (
                        <p className="mt-1 text-sm text-slate-500">
                          {formatPhone(address.phone)}
                        </p>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setModal({ initial: address })}
                          className="h-9 rounded-lg border border-slate-300 px-3 text-slate-700 transition hover:border-brand hover:text-brand"
                        >
                          Edit
                        </button>
                        {!address.isDefault && (
                          <button
                            type="button"
                            onClick={() => makeDefault(address)}
                            disabled={busy}
                            className="h-9 rounded-lg border border-slate-300 px-3 text-slate-700 transition hover:border-brand hover:text-brand disabled:opacity-50"
                          >
                            Set as default
                          </button>
                        )}
                        <div className="ml-auto flex items-center gap-2">
                          {confirmId === address._id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => removeAddress(address._id)}
                                disabled={busy}
                                className="h-9 rounded-lg bg-[#c1121f] px-3 text-white disabled:opacity-60"
                              >
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmId(null)}
                                className="h-9 rounded-lg border border-slate-300 px-3 text-slate-700"
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmId(address._id)}
                              className="h-9 rounded-lg border border-slate-300 px-3 text-[#c1121f] transition hover:border-[#c1121f]"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {modal && (
        <AddressModal
          initial={modal.initial}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            setNotice("Address saved");
            load();
          }}
        />
      )}
    </section>
  );
}
