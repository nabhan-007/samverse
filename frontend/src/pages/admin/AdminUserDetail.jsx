import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import Avatar from "../../components/Avatar";
import { formatPhone, localPhone } from "../../utils/phone";
import { formatDatePadded as joined } from "../../utils/date";

const label =
  "mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600";

export default function AdminUserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(null);
  const [dialogError, setDialogError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    let alive = true;

    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await adminApi.get(`/admin/users/${id}`);
        if (!alive) return;
        setUser(data.user);
        setAddresses(data.addresses);
        setForm({
          name: data.user.name,
          phone: localPhone(data.user.phone),
        });
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load this user");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [id]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setErrors({});
    try {
      const { data } = await adminApi.patch(`/admin/users/${id}`, form);
      setUser(data.user);
      setForm({ name: data.user.name, phone: localPhone(data.user.phone) });
      setNotice("Changes saved");
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else setError(err.response?.data?.message || "Could not save the user");
    } finally {
      setBusy(false);
    }
  };

  const openTarget = (next) => {
    setDialogError("");
    setTarget(next);
  };

  const runAction = async () => {
    setActionBusy(true);
    setError("");
    setNotice("");
    setDialogError("");
    try {
      if (target.action === "delete") {
        await adminApi.delete(`/admin/users/${id}`);
        navigate("/admin/users");
        return;
      }
      await adminApi.patch(`/admin/users/${id}/${target.action}`);
      setUser((u) => ({ ...u, isBlocked: target.action === "block" }));
      setNotice(target.action === "block" ? "User blocked" : "User unblocked");
      setTarget(null);
    } catch (err) {
      setDialogError(err.response?.data?.message || "Could not update the user");
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <AdminShell title="User details">
        <PageLoader label="Loading user" />
      </AdminShell>
    );
  }

  if (!user) {
    return (
      <AdminShell title="User details">
        <p className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
          {error}
        </p>
        <Link
          to="/admin/users"
          className="mt-4 inline-block text-sm font-semibold text-brand"
        >
          ← Back to users
        </Link>
      </AdminShell>
    );
  }

  const input = (name) =>
    `h-11 w-full rounded-lg border px-3.5 text-[15px] outline-none transition focus:ring-2 ${
      errors[name]
        ? "border-red-400 focus:border-red-500 focus:ring-red-100"
        : "border-slate-300 focus:border-brand focus:ring-brand/15"
    }`;

  const dialog =
    target?.action === "delete"
      ? {
          danger: true,
          title: "Delete this user?",
          message: `${user.name} and their saved addresses will be removed permanently. This cannot be undone.`,
          confirmLabel: "Delete user",
        }
      : target?.action === "block"
        ? {
            danger: true,
            title: "Block this user?",
            message: `${user.name} will be signed out of new sessions and cannot sign in until unblocked.`,
            confirmLabel: "Block user",
          }
        : {
            danger: false,
            title: "Unblock this user?",
            message: `${user.name} will be able to sign in and shop again.`,
            confirmLabel: "Unblock user",
          };

  return (
    <AdminShell title={user.name} subtitle={user.email}>
      <div className="mx-auto max-w-4xl">
        <Link
          to="/admin/users"
          className="text-sm font-semibold text-slate-500 hover:text-brand"
        >
          ← Back to users
        </Link>

        {(notice || error) && (
          <p
            role={error ? "alert" : "status"}
            className={`mb-4 mt-3 rounded-lg px-4 py-2.5 text-sm ${
              error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {error || notice}
          </p>
        )}

        <section className="mt-3 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start gap-4">
            <Avatar
              url={user.avatar?.url}
              name={user.name}
              className="h-16 w-16"
              textClassName="text-xl"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-slate-900">{user.name}</h2>
              <p className="mt-0.5 text-sm text-slate-600">{user.email}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
                    user.isBlocked
                      ? "bg-red-50 text-[#c1121f]"
                      : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {user.isBlocked ? "Blocked" : "Active"}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  {user.provider === "local" ? "Email login" : user.provider}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
                    user.emailVerified
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {user.emailVerified ? "Email verified" : "Unverified"}
                </span>
              </div>
            </div>
            <dl className="text-sm">
              <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                Phone
              </dt>
              <dd className="text-slate-800">
                {user.phone ? formatPhone(user.phone) : "Not set"}
              </dd>
              <dt className="mt-3 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                Joined
              </dt>
              <dd className="text-slate-800">{joined(user.createdAt)}</dd>
            </dl>
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">
            Edit name and phone
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Email stays user-owned: it changes only after a code sent to the new
            address is confirmed.
          </p>

          <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2">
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

            <div className="flex justify-end sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="h-11 rounded-lg bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
              >
                {busy ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </section>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              Saved addresses
            </h2>
            <span className="text-sm text-slate-500">
              {addresses.length} total
            </span>
          </div>

          {addresses.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No addresses saved.</p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {addresses.map((address) => (
                <li
                  key={address._id}
                  className="rounded-xl border border-slate-200 p-4 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {address.label}
                    </span>
                    {address.isDefault && (
                      <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-slate-700">{address.name}</p>
                  <p className="text-slate-600">{address.address}</p>
                  <p className="text-slate-600">
                    {address.city}, {address.pin}
                  </p>
                  <p className="mt-1 text-slate-500">
                    {formatPhone(address.phone)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-5 rounded-2xl border border-red-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">Account actions</h2>
          <p className="mt-1 text-sm text-slate-500">
            Blocking keeps the account but stops sign-in. Deleting removes the
            user, their addresses and their photo.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              onClick={() =>
                openTarget({ action: user.isBlocked ? "unblock" : "block" })
              }
              className={`h-10 rounded-lg border px-4 text-sm font-semibold ${
                user.isBlocked
                  ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  : "border-red-300 text-[#c1121f] hover:bg-red-50"
              }`}
            >
              {user.isBlocked ? "Unblock user" : "Block user"}
            </button>
            <button
              onClick={() => openTarget({ action: "delete" })}
              className="h-10 rounded-lg border border-red-300 px-4 text-sm font-semibold text-[#c1121f] hover:bg-red-50"
            >
              Delete user
            </button>
          </div>
        </section>
      </div>

      {target && (
        <ConfirmDialog
          {...dialog}
          busy={actionBusy}
          onConfirm={runAction}
          onClose={() => {
            setTarget(null);
            setDialogError("");
          }}
        >
          {dialogError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-600">
              {dialogError}
            </p>
          )}
        </ConfirmDialog>
      )}
    </AdminShell>
  );
}
