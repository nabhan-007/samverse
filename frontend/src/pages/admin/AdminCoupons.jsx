import { useEffect, useState } from "react";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { hasErrors } from "../../utils/validation";
import useDialog from "../../utils/useDialog";

const empty = {
  code: "", description: "", type: "flat", value: "", maxDiscount: "",
  minCartValue: 0, expiresAt: "", maxUses: "", maxUsesPerUser: "",
  scope: "all", categoryIds: [], productIds: [], eligibleCities: "",
  eligibleStates: "", stackGroup: "catalog", isActive: true,
};

const joined = (value) => value ? new Date(value).toLocaleDateString("en-IN") : "No date";

// Mirrors backend/src/validators/couponValidator.js.
const validateCoupon = (form) => {
  const errors = {};
  if (!/^[A-Z0-9-]{3,20}$/.test(String(form.code ?? "").trim().toUpperCase()))
    errors.code = "Use 3-20 letters, numbers or hyphens";

  const value = Number(form.value);
  if (!Number.isFinite(value) || value <= 0) errors.value = "Enter a valid value";
  else if (form.type === "percent" && value > 100)
    errors.value = "A percentage coupon cannot exceed 100%";

  const filled = (v) => v !== undefined && v !== null && v !== "";
  if (filled(form.minCartValue) &&
      (!Number.isFinite(Number(form.minCartValue)) || Number(form.minCartValue) < 0))
    errors.minCartValue = "Minimum cart value cannot be negative";
  if (filled(form.maxDiscount) &&
      (!Number.isFinite(Number(form.maxDiscount)) || Number(form.maxDiscount) < 0))
    errors.maxDiscount = "Discount cap cannot be negative";
  if (filled(form.maxUses) &&
      (!Number.isInteger(Number(form.maxUses)) || Number(form.maxUses) < 1))
    errors.maxUses = "Enter a whole number, 1 or more";
  if (filled(form.maxUsesPerUser) &&
      (!Number.isInteger(Number(form.maxUsesPerUser)) || Number(form.maxUsesPerUser) < 1))
    errors.maxUsesPerUser = "Enter a whole number, 1 or more";
  if (form.expiresAt && Number.isNaN(new Date(form.expiresAt).getTime()))
    errors.expiresAt = "Enter a valid date";

  return errors;
};

export default function AdminCoupons() {
  const [coupons, setCoupons] = useState([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState("");
  const [errors, setErrors] = useState({});
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [categoryNames, setCategoryNames] = useState({});
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryQuery, setCategoryQuery] = useState("");
  const [productOptions, setProductOptions] = useState([]);
  const [productSearch, setProductSearch] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const formRef = useDialog(() => {
    setForm(null);
    setErrors({});
  }, Boolean(form));

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    const id = setTimeout(() => setProductQuery(productSearch.trim()), 350);
    return () => clearTimeout(id);
  }, [productSearch]);

  useEffect(() => {
    const id = setTimeout(() => setCategoryQuery(categorySearch.trim()), 300);
    return () => clearTimeout(id);
  }, [categorySearch]);

  useEffect(() => {
    if (form?.scope !== "category") return undefined;
    let alive = true;
    adminApi
      .get("/admin/categories", {
        params: { search: categoryQuery, page: 1, limit: 20, status: "all" },
      })
      .then(({ data }) => {
        if (!alive) return;
        const list = data.categories || [];
        setCategoryOptions(list);
        setCategoryNames((prev) => ({
          ...prev,
          ...Object.fromEntries(list.map((category) => [category._id, category.name])),
        }));
      })
      .catch(() => {
        if (alive) setCategoryOptions([]);
      });
    return () => {
      alive = false;
    };
  }, [form?.scope, categoryQuery]);

  useEffect(() => {
    if (form?.scope !== "product") return undefined;
    let alive = true;
    adminApi
      .get("/admin/products", { params: { search: productQuery, page: 1, limit: 20, status: "active" } })
      .then(({ data }) => {
        if (alive) setProductOptions(data.products || []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [form?.scope, productQuery]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data } = await adminApi.get("/admin/coupons", {
          params: { search: query, page, limit: 10 },
        });
        if (!alive) return;
        setCoupons(data.data.coupons);
        setTotalPages(data.data.pagination.totalPages);
        setTotal(data.data.pagination.total);
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load coupons");
      }
    })();
    return () => { alive = false; };
  }, [query, page, refresh]);

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: "" }));
    setFormError("");
  };
  const toggleScopeId = (key, id) =>
    setForm((f) => ({
      ...f,
      [key]: f[key].includes(id) ? f[key].filter((v) => v !== id) : [...f[key], id],
    }));
  const reload = () => setRefresh((n) => n + 1);

  const save = async (e) => {
    e.preventDefault();
    setError("");
    setFormError("");
    const found = validateCoupon(form);
    setErrors(found);
    if (hasErrors(found)) return;
    setBusy(true);
    try {
      const emptyToNull = (value) =>
        value === "" || value === undefined || value === null ? null : value;
      const payload = {
        ...form,
        maxDiscount: emptyToNull(form.maxDiscount),
        maxUses: emptyToNull(form.maxUses),
        maxUsesPerUser: emptyToNull(form.maxUsesPerUser),
      };
      if (form._id) await adminApi.patch(`/admin/coupons/${form._id}`, payload);
      else await adminApi.post("/admin/coupons", payload);
      setForm(null);
      setErrors({});
      setNotice(form._id ? "Coupon updated" : "Coupon created");
      reload();
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else setFormError(err.response?.data?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (coupon) => {
    setError("");
    setNotice("");
    try {
      await adminApi.patch(`/admin/coupons/${coupon._id}/toggle`);
      setNotice(coupon.isActive ? `${coupon.code} disabled` : `${coupon.code} enabled`);
      reload();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update the coupon");
    }
  };

  const confirmRemove = async () => {
    if (!target) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await adminApi.delete(`/admin/coupons/${target._id}`);
      setNotice(`${target.code} deleted`);
      setError("");
      setTarget(null);
      if (coupons.length === 1 && page > 1) setPage(page - 1);
      else reload();
    } catch (err) {
      setDeleteError(err.response?.data?.message || "Could not delete the coupon");
    } finally {
      setDeleteBusy(false);
    }
  };

  const input = (name) =>
    `mt-1 h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-brand ${
      errors[name] ? "border-red-400" : "border-slate-200"
    }`;
  const fieldError = (name) =>
    errors[name] ? (
      <span className="mt-1 block text-xs text-red-600">{errors[name]}</span>
    ) : null;

  return (
    <AdminShell title="Coupons" subtitle="Codes, eligibility and discount rules">
      {(notice || error) && (
        <p className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`}>
          {error || notice}
        </p>
      )}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 p-4 md:p-5">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search codes" aria-label="Search codes" className="h-10 w-full max-w-xs rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand" />
          <div className="flex items-center gap-3">
            <p className="text-sm text-slate-500">{total} {total === 1 ? "coupon" : "coupons"}</p>
            <button onClick={() => { setFormError(""); setErrors({}); setCategorySearch(""); setCategoryQuery(""); setForm({ ...empty }); }} className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">Add coupon</button>
          </div>
        </div>

        {coupons.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500">No coupons yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-400">
                <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Discount</th><th className="px-4 py-3">Scope</th><th className="px-4 py-3">Min cart</th><th className="px-4 py-3">Group</th><th className="px-4 py-3">Used</th><th className="px-4 py-3">Expires</th><th className="px-4 py-3 text-right">Action</th></tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => (
                  <tr key={coupon._id} className="border-t border-slate-100">
                    <td className="px-4 py-3">
                      <span className="font-semibold text-ink">{coupon.code}</span>
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${coupon.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        {coupon.isActive ? "Live" : "Off"}
                      </span>
                      <p className="text-xs text-slate-400">{coupon.description}</p>
                    </td>
                    <td className="px-4 py-3">{coupon.type === "flat" ? `₹${coupon.value} off` : `${coupon.value}% off`}{coupon.maxDiscount ? ` · cap ₹${coupon.maxDiscount}` : ""}</td>
                    <td className="px-4 py-3 capitalize">{coupon.scope === "all" ? "All products" : coupon.scope}</td>
                    <td className="px-4 py-3">{coupon.minCartValue ? `₹${coupon.minCartValue}` : "None"}</td>
                    <td className="px-4 py-3 capitalize">{coupon.stackGroup}</td>
                    <td className="px-4 py-3">{coupon.usedCount}{coupon.maxUses ? ` / ${coupon.maxUses}` : ""}</td>
                    <td className="px-4 py-3">{joined(coupon.expiresAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button onClick={() => { setFormError(""); setErrors({}); setCategorySearch(""); setCategoryQuery(""); setForm({ ...coupon, maxDiscount: coupon.maxDiscount ?? "", maxUses: coupon.maxUses ?? "", maxUsesPerUser: coupon.maxUsesPerUser ?? "" }); }} className="text-xs font-semibold text-brand">Edit</button>
                        <button onClick={() => toggle(coupon)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600">
                          {coupon.isActive ? "Disable" : "Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError("");
                            setTarget(coupon);
                          }}
                          disabled={coupon.usedCount > 0}
                          title={coupon.usedCount > 0 ? "Used coupons can only be disabled" : undefined}
                          aria-label={`Delete ${coupon.code}`}
                          className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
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
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200/80 px-4 py-3">
          <button onClick={() => setPage((p) => Math.max(p - 1, 1))} disabled={page <= 1} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40">Previous</button>
          <span className="self-center text-sm text-slate-500">Page {page} of {totalPages}</span>
          <button onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40">Next</button>
        </div>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
          <form
            ref={formRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={form._id ? "Edit coupon" : "New coupon"}
            onSubmit={save}
            noValidate
            className="mx-auto w-full max-w-[620px] rounded-2xl bg-white p-6 shadow-xl outline-none"
          >
            <h2 className="text-lg font-bold text-ink">{form._id ? "Edit coupon" : "New coupon"}</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Code
                  <input value={form.code} onChange={set("code")} aria-invalid={Boolean(errors.code)} className={input("code")} placeholder="EID50" />
                </label>
                {fieldError("code")}
              </div>
              <label className="text-sm font-medium text-slate-700">Description<input value={form.description} onChange={set("description")} className={input("description")} /></label>
              <label className="text-sm font-medium text-slate-700">Type<select value={form.type} onChange={set("type")} className={input("type")}><option value="flat">Flat ₹ off</option><option value="percent">Percent off</option></select></label>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Value
                  <input type="number" min="0" value={form.value} onChange={set("value")} aria-invalid={Boolean(errors.value)} className={input("value")} />
                </label>
                {fieldError("value")}
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Max discount (₹)
                  <input type="number" min="0" value={form.maxDiscount} onChange={set("maxDiscount")} aria-invalid={Boolean(errors.maxDiscount)} className={input("maxDiscount")} />
                </label>
                {fieldError("maxDiscount")}
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Min cart value (₹)
                  <input type="number" min="0" value={form.minCartValue} onChange={set("minCartValue")} aria-invalid={Boolean(errors.minCartValue)} className={input("minCartValue")} />
                </label>
                {fieldError("minCartValue")}
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Expires
                  <input type="date" value={form.expiresAt ? String(form.expiresAt).slice(0, 10) : ""} onChange={set("expiresAt")} aria-invalid={Boolean(errors.expiresAt)} className={input("expiresAt")} />
                </label>
                {fieldError("expiresAt")}
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Max uses
                  <input type="number" min="1" value={form.maxUses} onChange={set("maxUses")} aria-invalid={Boolean(errors.maxUses)} className={input("maxUses")} />
                </label>
                {fieldError("maxUses")}
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Max uses per user
                  <input type="number" min="1" value={form.maxUsesPerUser} onChange={set("maxUsesPerUser")} aria-invalid={Boolean(errors.maxUsesPerUser)} className={input("maxUsesPerUser")} />
                </label>
                {fieldError("maxUsesPerUser")}
              </div>
              <label className="text-sm font-medium text-slate-700">Stack group<select value={form.stackGroup} onChange={set("stackGroup")} className={input("stackGroup")}><option value="catalog">Catalog</option><option value="payment">Payment</option><option value="category">Category</option></select></label>
              <label className="text-sm font-medium text-slate-700">Scope<select value={form.scope} onChange={set("scope")} className={input("scope")}><option value="all">All products</option><option value="category">Category</option><option value="product">Product</option></select></label>
              {form.scope === "category" && (
                <div className="rounded-xl border border-slate-200 p-3 sm:col-span-2">
                  <p className="text-xs font-semibold text-slate-600">Categories this coupon applies to</p>
                  {form.categoryIds.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {form.categoryIds.map((id) => (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/5 px-2.5 py-1 text-xs font-medium text-brand"
                        >
                          {categoryNames[id] || id}
                          <button
                            type="button"
                            aria-label={`Remove ${categoryNames[id] || id}`}
                            onClick={() => toggleScopeId("categoryIds", id)}
                            className="leading-none"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <input
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Search categories"
                    aria-label="Search categories for coupon scope"
                    className="mt-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand"
                  />
                  <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                    {categoryOptions.map((category) => (
                      <label key={category._id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
                        <input type="checkbox" checked={form.categoryIds.includes(category._id)} onChange={() => toggleScopeId("categoryIds", category._id)} className="h-4 w-4 accent-brand" />
                        {category.name}
                      </label>
                    ))}
                    {categoryOptions.length === 0 && <p className="px-2 py-1 text-sm text-slate-400">No categories found</p>}
                  </div>
                  <p className="mt-2 text-xs text-slate-400">{form.categoryIds.length} selected</p>
                </div>
              )}
              {form.scope === "product" && (
                <div className="rounded-xl border border-slate-200 p-3 sm:col-span-2">
                  <p className="text-xs font-semibold text-slate-600">Products this coupon applies to</p>
                  <input value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Search products" aria-label="Search products for coupon scope" className="mt-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand" />
                  <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                    {productOptions.map((product) => (
                      <label key={product._id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
                        <input type="checkbox" checked={form.productIds.includes(product._id)} onChange={() => toggleScopeId("productIds", product._id)} className="h-4 w-4 accent-brand" />
                        {product.name}
                      </label>
                    ))}
                    {productOptions.length === 0 && <p className="px-2 py-1 text-sm text-slate-400">No products found</p>}
                  </div>
                  <p className="mt-2 text-xs text-slate-400">{form.productIds.length} selected</p>
                </div>
              )}
              <label className="text-sm font-medium text-slate-700">Eligible cities <span className="font-normal text-slate-400">(comma separated)</span><input value={form.eligibleCities} onChange={set("eligibleCities")} className={input("eligibleCities")} /></label>
              <label className="text-sm font-medium text-slate-700">Eligible states <span className="font-normal text-slate-400">(comma separated)</span><input value={form.eligibleStates} onChange={set("eligibleStates")} className={input("eligibleStates")} /></label>
            </div>
            {formError && <p className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{formError}</p>}
            <div className="mt-6 flex gap-3">
              <button type="submit" disabled={busy} className="h-11 flex-1 rounded-lg bg-brand text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving..." : "Save coupon"}</button>
              <button type="button" onClick={() => { setForm(null); setErrors({}); }} className="h-11 rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-600">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {target && (
        <ConfirmDialog
          danger
          title="Delete coupon"
          message={`Delete "${target.code}"? This cannot be undone.`}
          confirmLabel="Delete"
          busy={deleteBusy}
          onConfirm={confirmRemove}
          onClose={() => {
            setTarget(null);
            setDeleteError("");
          }}
        >
          {deleteError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-600">
              {deleteError}
            </p>
          )}
        </ConfirmDialog>
      )}
    </AdminShell>
  );
}
