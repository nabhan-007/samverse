import { useState } from "react";
import AdminShell from "../../components/admin/AdminShell";
import ChangeEmail from "../../components/profile/ChangeEmail";
import ChangePassword from "../../components/profile/ChangePassword";
import adminApi, { getAdmin, getAdminToken, setAdmin } from "../../api/admin";

export default function AdminAccount() {
  const [admin, setAdminState] = useState(getAdmin());
  const [notice, setNotice] = useState("");

  const onEmailChanged = (user) => {
    const next = { ...admin, ...user };
    setAdmin(getAdminToken(), next);
    setAdminState(next);
    setNotice("Email updated. Use the new address next time you sign in.");
  };

  return (
    <AdminShell title="Account" subtitle="Your admin sign-in details">
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-4">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-brand text-xl font-bold text-white">
              {(admin?.name || "A").charAt(0).toUpperCase()}
            </span>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {admin?.name || "Admin"}
              </h2>
              <p className="text-sm text-slate-600">{admin?.email}</p>
              <span className="mt-1 inline-block rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand">
                Admin
              </span>
            </div>
          </div>
        </section>

        {notice && (
          <p className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
            {notice}
          </p>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">Email address</h2>
          <p className="mt-1 text-sm text-slate-500">
            Changing it sends a 6-digit code to the new address.
          </p>
          <ChangeEmail
            currentEmail={admin?.email}
            onChanged={onEmailChanged}
            client={adminApi}
          />
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">Password</h2>
          <p className="mt-1 text-sm text-slate-500">
            At least 8 characters, with upper case, lower case and a number.
          </p>
          <ChangePassword client={adminApi} />
        </section>
      </div>
    </AdminShell>
  );
}
