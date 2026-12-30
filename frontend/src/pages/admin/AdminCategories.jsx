import { useEffect, useState } from "react";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import useDialog from "../../utils/useDialog";

const PAGE_SIZES = [10, 25, 50];

const CONFIRM = {
  delete: {
    title: "Delete this category?",
    message: (category) =>
      `${category.name} will be hidden from shoppers. Its products move to Uncategorized, and you can restore the category later.`,
    confirmLabel: "Delete category",
    danger: true,
  },
  restore: {
    title: "Restore this category?",
    message: (category) => `${category.name} will be visible again.`,
    confirmLabel: "Restore",
    danger: false,
  },
  block: {
    title: "Block this category?",
    message: (category) =>
      `${category.name} and its products will disappear from the storefront. You still see them here, and you can unblock any time.`,
    confirmLabel: "Block category",
    danger: false,
  },
  unblock: {
    title: "Unblock this category?",
    message: (category) => `${category.name} and its products will return to the storefront.`,
    confirmLabel: "Unblock",
    danger: false,
  },
};

const joined = (value) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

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
        aria-label="Categories per page"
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
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Chevron dir="left" />
        </button>
        <button
          onClick={onNext}
          disabled={page >= totalPages || loading}
          aria-label="Next page"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Chevron dir="right" />
        </button>
      </div>
    </div>
  );
}

function CategoryForm({ initial, busy, error, onSave, onClose }) {
  const ref = useDialog(onClose);
  const [name, setName] = useState(initial.name || "");
  const [slug, setSlug] = useState(initial.slug || "");
  const [localError, setLocalError] = useState("");
  const shownError = localError || error;

  const submit = (e) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setLocalError("Name must be at least 2 characters");
      return;
    }
    onSave({ name: name.trim(), slug: slug.trim() });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={initial._id ? "Edit category" : "New category"}
        onSubmit={submit}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-[420px] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl outline-none"
      >
        <h2 className="text-lg font-bold text-slate-900">
          {initial._id ? "Edit category" : "New category"}
        </h2>
        {shownError && (
          <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-600">
            {shownError}
          </p>
        )}
        <label className="mt-5 block text-sm font-medium text-slate-700">
          Name
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setLocalError("");
            }}
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
            placeholder="Phones"
          />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">
          Slug <span className="font-normal text-slate-400">(optional)</span>
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
            placeholder="phones"
          />
        </label>
        <div className="mt-6 flex gap-3">
          <button
            type="submit"
            disabled={busy}
            className="h-11 flex-1 rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
          >
            {busy ? "Saving..." : "Save category"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

export default function AdminCategories() {
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [view, setView] = useState("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null);
  const [saveError, setSaveError] = useState("");
  const [target, setTarget] = useState(null);
  const [dialogError, setDialogError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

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
        const { data } = await adminApi.get("/admin/categories", {
          params: { search: query, page, limit, status: view },
        });
        if (!alive) return;
        setCategories(data.categories);
        setPagination(data.pagination);
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load categories");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [query, page, limit, view, refresh]);

  const reload = () => setRefresh((n) => n + 1);

  const save = async (form) => {
    setBusy(true);
    setSaveError("");
    setError("");
    setNotice("");
    try {
      if (editing._id) {
        await adminApi.patch(`/admin/categories/${editing._id}`, form);
        setNotice("Category updated");
      } else {
        await adminApi.post("/admin/categories", form);
        setNotice("Category created");
        setPage(1);
      }
      setEditing(null);
      reload();
    } catch (err) {
      const errors = err.response?.data?.errors;
      setSaveError(
        errors ? Object.values(errors).join(" ") : err.response?.data?.message || "Could not save",
      );
    } finally {
      setBusy(false);
    }
  };

  const openTarget = (next) => {
    setDialogError("");
    setTarget(next);
  };

  const runAction = async () => {
    const { category, action } = target;
    setBusy(true);
    setError("");
    setNotice("");
    setDialogError("");
    try {
      if (action === "delete") {
        await adminApi.delete(`/admin/categories/${category._id}`);
        setNotice(`${category.name} was deleted. Its products moved to Uncategorized.`);
        if (categories.length === 1 && page > 1) setPage(page - 1);
        else reload();
      } else if (action === "restore") {
        await adminApi.patch(`/admin/categories/${category._id}/restore`);
        setNotice(`${category.name} is active again`);
        reload();
      } else {
        await adminApi.patch(`/admin/categories/${category._id}/status`, {
          status: action === "block" ? "unlisted" : "active",
        });
        setNotice(
          action === "block"
            ? `${category.name} is blocked and hidden from the storefront`
            : `${category.name} is visible on the storefront again`,
        );
        reload();
      }
      setTarget(null);
    } catch (err) {
      setDialogError(err.response?.data?.message || "Could not update the category");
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
      title="Category management"
      subtitle="Organise the products shoppers browse"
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
          <div className="relative w-full sm:max-w-[480px]">
            <svg
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search categories"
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
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => {
                setView((v) => (v === "active" ? "deleted" : "active"));
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              {view === "active" ? "View deleted" : "View active"}
            </button>
            {view === "active" && (
              <button
                onClick={() => {
                  setSaveError("");
                  setEditing({ name: "", slug: "" });
                }}
                className="h-9 rounded-lg bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark"
              >
                Add category
              </button>
            )}
            {pager}
          </div>
        </div>

        {loading ? (
          <PageLoader label="Loading categories" className="px-4 py-16" />
        ) : categories.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500">
            {query ? `No categories match "${query}"` : "No categories here"}
          </p>
        ) : (
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.07em] text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Slug</th>
                  <th className="px-4 py-3 font-semibold">Products</th>
                  <th className="px-4 py-3 font-semibold">Created</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((category) => (
                  <tr
                    key={category._id}
                    className="border-t border-slate-100 transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3">
                      <span className="font-medium text-slate-900">{category.name}</span>
                      {category.isSystem && (
                        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                          System
                        </span>
                      )}
                      {category.status === "unlisted" && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          Blocked
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{category.slug}</td>
                    <td className="px-4 py-3 text-slate-600">{category.productCount ?? 0}</td>
                    <td className="px-4 py-3 text-slate-600">{joined(category.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {view === "deleted" ? (
                          <button
                            onClick={() => openTarget({ category, action: "restore" })}
                            className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                          >
                            Restore
                          </button>
                        ) : category.isSystem ? (
                          <span className="text-xs text-slate-400">Locked</span>
                        ) : (
                          <>
                            <button
                              onClick={() =>
                                openTarget({
                                  category,
                                  action: category.status === "unlisted" ? "unblock" : "block",
                                })
                              }
                              className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                            >
                              {category.status === "unlisted" ? "Unblock" : "Block"}
                            </button>
                            <button
                              onClick={() => {
                                setSaveError("");
                                setEditing(category);
                              }}
                              className="rounded-lg px-2 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => openTarget({ category, action: "delete" })}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#c1121f] hover:text-[#c1121f]"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="divide-y divide-slate-100 md:hidden">
          {categories.map((category) => (
            <div key={category._id} className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">
                  {category.name}
                  {category.isSystem && (
                    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                      System
                    </span>
                  )}
                  {category.status === "unlisted" && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                      Blocked
                    </span>
                  )}
                </p>
                <p className="truncate text-sm text-slate-500">
                  {category.slug} · {joined(category.createdAt)}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {view === "deleted" ? (
                  <button
                    onClick={() => openTarget({ category, action: "restore" })}
                    className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-700"
                  >
                    Restore
                  </button>
                ) : category.isSystem ? (
                  <span className="text-xs text-slate-400">Locked</span>
                ) : (
                  <>
                    <button
                      onClick={() =>
                        openTarget({
                          category,
                          action: category.status === "unlisted" ? "unblock" : "block",
                        })
                      }
                      className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-700"
                    >
                      {category.status === "unlisted" ? "Unblock" : "Block"}
                    </button>
                    <button
                      onClick={() => {
                        setSaveError("");
                        setEditing(category);
                      }}
                      className="rounded-lg px-2 py-1.5 text-xs font-semibold text-brand"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => openTarget({ category, action: "delete" })}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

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

      {editing && (
        <CategoryForm
          initial={editing}
          busy={busy}
          error={saveError}
          onSave={save}
          onClose={() => {
            setEditing(null);
            setSaveError("");
          }}
        />
      )}
      {target && (
        <ConfirmDialog
          danger={CONFIRM[target.action].danger}
          title={CONFIRM[target.action].title}
          message={CONFIRM[target.action].message(target.category)}
          confirmLabel={CONFIRM[target.action].confirmLabel}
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
