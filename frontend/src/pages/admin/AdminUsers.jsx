import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import Avatar from "../../components/Avatar";
import { formatPhone } from "../../utils/phone";
import { formatDatePadded as joined } from "../../utils/date";

const PAGE_SIZES = [10, 25, 50];

const dialogFor = (target) => {
  const name = target.user.name;
  if (target.action === "delete")
    return {
      danger: true,
      title: "Delete this user?",
      message: `${name} and their saved addresses will be removed permanently. This cannot be undone.`,
      confirmLabel: "Delete user",
    };
  if (target.action === "block")
    return {
      danger: true,
      title: "Block this user?",
      message: `${name} will be signed out of new sessions and cannot sign in until unblocked.`,
      confirmLabel: "Block user",
    };
  return {
    danger: false,
    title: "Unblock this user?",
    message: `${name} will be able to sign in and shop again.`,
    confirmLabel: "Unblock user",
  };
};

const Chevron = ({ dir }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={dir === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
  </svg>
);

function Pager({ limit, onLimit, page, totalPages, total, from, to, loading, onPrev, onNext }) {
  return (
    <div className="flex items-center gap-3">
      <select
        value={limit}
        onChange={(e) => onLimit(Number(e.target.value))}
        aria-label="Users per page"
        className="h-9 min-w-[74px] rounded-lg border border-slate-200 bg-white pl-3 pr-2 text-sm font-medium text-slate-700 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
      >
        {PAGE_SIZES.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>

      <p className="text-sm text-slate-500">
        {total === 0 ? "0" : `${from} – ${to}`} of {total}
      </p>

      <div className="flex items-center gap-1">
        <button
          onClick={onPrev}
          disabled={page <= 1 || loading}
          aria-label="Previous page"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Chevron dir="left" />
        </button>
        <button
          onClick={onNext}
          disabled={page >= totalPages || loading}
          aria-label="Next page"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Chevron dir="right" />
        </button>
      </div>
    </div>
  );
}

export default function AdminUsers() {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("latest");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [target, setTarget] = useState(null);
  const [dialogError, setDialogError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let alive = true;

    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await adminApi.get("/admin/users", {
          params: { search: query, sort, page, limit },
        });
        if (!alive) return;
        setUsers(data.users);
        setPagination(data.pagination);
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load users");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [query, sort, page, limit]);

  const openTarget = (next) => {
    setDialogError("");
    setTarget(next);
  };

  const runAction = async () => {
    const { user, action } = target;
    setBusy(true);
    setError("");
    setNotice("");
    setDialogError("");
    try {
      if (action === "delete") {
        await adminApi.delete(`/admin/users/${user._id}`);
        setNotice(`${user.name} was deleted`);
        setTarget(null);
        // deleting the only row on a page would leave it empty
        if (users.length === 1 && page > 1) setPage(page - 1);
        else setUsers((list) => list.filter((u) => u._id !== user._id));
        return;
      }

      const { data } = await adminApi.patch(`/admin/users/${user._id}/${action}`);
      setUsers((list) =>
        list.map((u) =>
          u._id === user._id ? { ...u, isBlocked: data.data.isBlocked } : u,
        ),
      );
      setNotice(
        data.data.isBlocked ? `${user.name} is blocked` : `${user.name} is unblocked`,
      );
      setTarget(null);
    } catch (err) {
      setDialogError(err.response?.data?.message || "Could not update the user");
    } finally {
      setBusy(false);
    }
  };

  const from =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);

  const pager = (
    <Pager
      limit={limit}
      onLimit={(value) => {
        setLimit(value);
        setPage(1);
      }}
      page={page}
      totalPages={pagination.totalPages}
      total={pagination.total}
      from={from}
      to={to}
      loading={loading}
      onPrev={() => setPage((p) => Math.max(p - 1, 1))}
      onNext={() => setPage((p) => p + 1)}
    />
  );

  return (
    <AdminShell
      title="User management"
      subtitle="Search, review and manage accounts"
    >
      {(notice || error) && (
        <p
          className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${
            error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {error || notice}
        </p>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 sm:flex-row sm:items-center sm:justify-between md:p-5">
          <div className="flex w-full items-center gap-2 sm:max-w-[620px]">
            <div className="relative w-full">
              <svg
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email or phone"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-10 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
              {search && (
                <button
                  onClick={() => {
                    setSearch("");
                    setQuery("");
                    setPage(1);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label="Sort users"
              className="h-11 shrink-0 rounded-xl border border-slate-200 bg-white pl-3 pr-8 text-sm font-medium text-slate-700 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            >
              <option value="latest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Name A to Z</option>
            </select>
          </div>

          {pager}
        </div>

        {loading ? (
          <PageLoader label="Loading users" className="px-4 py-16" />
        ) : users.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500">
            {query ? `No users match "${query}"` : "No users yet"}
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.07em] text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Joined</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr
                      key={user._id}
                      onClick={() => navigate(`/admin/users/${user._id}`)}
                      className="cursor-pointer border-t border-slate-100 transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar url={user.avatar?.url} name={user.name} />
                          <span className="font-medium text-slate-900">
                            {user.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{user.email}</td>
                      <td className="px-4 py-3 text-slate-600">{user.phone ? formatPhone(user.phone) : "Not added"}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {joined(user.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            user.isBlocked
                              ? "bg-red-50 text-[#c1121f]"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              user.isBlocked ? "bg-[#c1121f]" : "bg-emerald-500"
                            }`}
                          />
                          {user.isBlocked ? "Blocked" : "Active"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            to={`/admin/users/${user._id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-lg px-2 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10"
                          >
                            View
                          </Link>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openTarget({
                                user,
                                action: user.isBlocked ? "unblock" : "block",
                              });
                            }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              user.isBlocked
                                ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                : "border-red-300 text-[#c1121f] hover:bg-red-50"
                            }`}
                          >
                            {user.isBlocked ? "Unblock" : "Block"}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openTarget({ user, action: "delete" });
                            }}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#c1121f] hover:text-[#c1121f]"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {users.map((user) => (
                <div key={user._id} className="p-4">
                  <Link
                    to={`/admin/users/${user._id}`}
                    className="flex items-start justify-between gap-3"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <Avatar url={user.avatar?.url} name={user.name} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {user.name}
                        </p>
                        <p className="truncate text-sm text-slate-600">
                          {user.email}
                        </p>
                        <p className="text-sm text-slate-500">{user.phone ? formatPhone(user.phone) : "Not added"}</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                        user.isBlocked
                          ? "bg-red-50 text-[#c1121f]"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          user.isBlocked ? "bg-[#c1121f]" : "bg-emerald-500"
                        }`}
                      />
                      {user.isBlocked ? "Blocked" : "Active"}
                    </span>
                  </Link>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      Joined {joined(user.createdAt)}
                    </span>
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          openTarget({
                            user,
                            action: user.isBlocked ? "unblock" : "block",
                          })
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          user.isBlocked
                            ? "border-emerald-300 text-emerald-700"
                            : "border-red-300 text-[#c1121f]"
                        }`}
                      >
                        {user.isBlocked ? "Unblock" : "Block"}
                      </button>
                      <button
                        onClick={() => openTarget({ user, action: "delete" })}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200/80 px-4 py-3 md:px-5">
          <button
            onClick={() => setPage((p) => Math.max(p - 1, 1))}
            disabled={page <= 1 || loading}
            className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white"
          >
            Previous
          </button>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= pagination.totalPages || loading}
            className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white"
          >
            Next
          </button>
        </div>
      </div>

      {target && (
        <ConfirmDialog
          {...dialogFor(target)}
          busy={busy}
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
