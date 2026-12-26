import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios";
import { clearAuth, getUser, getToken, setAuth } from "../api/auth";
import Avatar from "../components/Avatar";
import AddressModal from "../components/profile/AddressModal";
import SettingsNav from "../components/profile/SettingsNav";
import PageLoader from "../components/PageLoader";
import { formatPhone } from "../utils/phone";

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
      <div className="mx-auto w-full max-w-[1000px]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          <Link to="/" className="hover:text-brand">
            Home
          </Link>{" "}
          › <span className="text-slate-700">My Profile</span>
        </p>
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
          <SettingsNav profile={profile} active="profile" onSignOut={signOut} />
          <div className="min-w-0 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-full bg-slate-200"
              title="Change photo"
            >
              <Avatar
                url={profile.avatar}
                name={profile.name}
                className="h-full w-full"
                textClassName="text-xl"
              />
              <span className="absolute inset-0 hidden place-items-center bg-slate-900/50 text-[11px] font-semibold text-white group-hover:grid">
                Change
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={uploadAvatar}
              className="hidden"
            />

            <div className="flex-1">
              <h2 className="text-xl font-bold text-slate-900">{profile.name}</h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {profile.phone ? formatPhone(profile.phone) : "No phone added"} ·{" "}
                {profile.email}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Member since{" "}
                {new Date(profile.createdAt).toLocaleDateString("en-IN", {
                  month: "long",
                  year: "numeric",
                })}
              </p>
            </div>

            <Link
              to="/profile/edit"
              className="grid h-10 shrink-0 place-items-center rounded-lg border border-brand px-5 text-sm font-medium text-brand transition hover:bg-brand/5"
            >
              Edit Profile
            </Link>
          </div>
        </div>

        <div id="addresses" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Saved addresses</h2>
              <p className="text-sm text-slate-500">
                {addressError ? "Addresses could not be loaded" : `${addresses.length} saved · used at checkout`}
              </p>
            </div>
            <button
              onClick={() => setModal({ initial: null })}
              className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark"
            >
              Add address
            </button>
          </div>

          {addressError ? (
            <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <span>{addressError}</span>
              <button type="button" onClick={() => retryLoad()} className="font-semibold underline">
                Retry
              </button>
            </div>
          ) : addresses.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
              No addresses yet. Add one to speed up checkout.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {addresses.map((address) => (
                <div
                  key={address._id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    {address.label}
                    {address.isDefault && (
                      <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand">
                        Default
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-sm text-slate-700">{address.name}</p>
                  <p className="text-sm text-slate-500">
                    {address.address}, {address.city}
                    {address.state ? `, ${address.state}` : ""} {address.pin}
                  </p>
                  <p className="text-sm text-slate-500">{formatPhone(address.phone)}</p>

                  <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
                    <button
                      onClick={() => setModal({ initial: address })}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:border-brand hover:text-brand"
                    >
                      Edit
                    </button>
                    {!address.isDefault && (
                      <button
                        onClick={() => makeDefault(address)}
                        disabled={busy}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:border-brand hover:text-brand disabled:opacity-50"
                      >
                        Set default
                      </button>
                    )}
                    {confirmId === address._id ? (
                      <>
                        <button
                          onClick={() => removeAddress(address._id)}
                          disabled={busy}
                          className="rounded-lg bg-[#c1121f] px-3 py-1.5 text-white disabled:opacity-60"
                        >
                          Confirm delete
                        </button>
                        <button
                          onClick={() => setConfirmId(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setConfirmId(address._id)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-[#c1121f] hover:border-[#c1121f]"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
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
