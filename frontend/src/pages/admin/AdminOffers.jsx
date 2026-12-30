import { useEffect, useState } from "react";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import useDialog from "../../utils/useDialog";

const empty = {
  scope: "product",
  title: "",
  description: "",
  type: "percent",
  value: "",
  productId: "",
  productName: "",
  categoryId: "",
  categoryName: "",
  code: "",
  maxUses: "",
  startsAt: "",
  endsAt: "",
  isActive: true,
  token: "",
};

const day = (value) => (value ? String(value).slice(0, 10) : "");
const displayDay = (value) => (value ? new Date(value).toLocaleDateString("en-IN") : "Always");
const statusTone = {
  live: "bg-emerald-50 text-emerald-700",
  scheduled: "bg-amber-50 text-amber-700",
  inactive: "bg-slate-100 text-slate-500",
  expired: "bg-rose-50 text-rose-600",
};

const toForm = (offer) => ({
  _id: offer._id,
  scope: offer.scope,
  title: offer.title || "",
  description: offer.description || "",
  type: offer.type || "percent",
  value: offer.value ?? "",
  productId: offer.product?._id || "",
  productName: offer.product?.name || "",
  categoryId: offer.category?._id || "",
  categoryName: offer.category?.name || "",
  code: offer.code || "",
  maxUses: offer.maxUses ?? "",
  startsAt: day(offer.startsAt),
  endsAt: day(offer.endsAt),
  isActive: Boolean(offer.isActive),
  token: offer.token || "",
});

const validateOffer = (form) => {
  const errors = {};
  if (String(form.title || "").trim().length < 2) errors.title = "Enter an offer title";
  const value = Number(form.value);
  if (!Number.isFinite(value) || value <= 0) errors.value = "Enter a valid amount";
  else if (form.scope === "referral" && (!Number.isInteger(value) || value < 1))
    errors.value = "Reward must be a whole number of rupees";
  else if (form.scope === "referral" && value > 5000)
    errors.value = "A referral reward cannot exceed ₹5000";
  else if (form.scope !== "referral" && form.type === "percent" && value > 100)
    errors.value = "A percentage discount cannot exceed 100%";
  if (form.scope === "product" && !form.productId) errors.product = "Choose a product";
  if (form.scope === "category" && !form.categoryId) errors.category = "Choose a category";
  if (form.code && form.scope === "referral" && !/^[A-Za-z0-9-]{4,24}$/.test(form.code.trim()))
    errors.code = "Use 4-24 letters, numbers or hyphens";
  if (
    form.scope === "referral" &&
    form.maxUses !== "" &&
    (!Number.isInteger(Number(form.maxUses)) || Number(form.maxUses) < 1)
  )
    errors.maxUses = "Enter a whole number, 1 or more";
  if (form.startsAt && form.endsAt && new Date(form.endsAt) <= new Date(form.startsAt))
    errors.dates = "The end date must be after the start date";
  return errors;
};

export default function AdminOffers() {
  const [offers, setOffers] = useState([]);
  const [scopeFilter, setScopeFilter] = useState("all");
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [productSearch, setProductSearch] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryQuery, setCategoryQuery] = useState("");
  const [target, setTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const formRef = useDialog(() => {
    setForm(null);
    setErrors({});
  }, Boolean(form));

  useEffect(() => {
    const id = setTimeout(() => setProductQuery(productSearch.trim()), 300);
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
        params: { search: categoryQuery, page: 1, limit: 50, status: "all" },
      })
      .then(({ data }) => {
        if (alive) setCategories(data.categories || []);
      })
      .catch(() => {
        if (alive) setCategories([]);
      });
    return () => {
      alive = false;
    };
  }, [form?.scope, categoryQuery]);

  useEffect(() => {
    if (form?.scope !== "product") return undefined;
    let alive = true;
    adminApi
      .get("/admin/products", {
        params: { search: productQuery, page: 1, limit: 20, status: "active" },
      })
      .then(({ data }) => {
        if (alive) setProducts(data.products || []);
      })
      .catch(() => {
        if (alive) setProducts([]);
      });
    return () => {
      alive = false;
    };
  }, [form?.scope, productQuery]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data } = await adminApi.get("/admin/offers", {
          params: scopeFilter === "all" ? {} : { scope: scopeFilter },
        });
        if (!alive) return;
        setOffers(data.data || []);
        setError("");
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load offers");
      }
    })();
    return () => {
      alive = false;
    };
  }, [scopeFilter, refresh]);

  const set = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: "" }));
    setFormError("");
  };

  const reload = () => setRefresh((n) => n + 1);

  const openNew = () => {
    setFormError("");
    setErrors({});
    setProductSearch("");
    setForm({ ...empty });
  };

  const openEdit = (offer) => {
    setFormError("");
    setErrors({});
    setProductSearch("");
    setForm(toForm(offer));
  };

  const save = async (e) => {
    e.preventDefault();
    setFormError("");
    const found = validateOffer(form);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    setBusy(true);
    try {
      const payload = {
        scope: form.scope,
        title: form.title.trim(),
        description: form.description.trim(),
        type: form.scope === "referral" ? "flat" : form.type,
        value: Number(form.value),
        startsAt: form.startsAt || null,
        endsAt: form.endsAt || null,
        isActive: Boolean(form.isActive),
      };
      if (form.scope === "product") payload.product = form.productId;
      if (form.scope === "category") payload.category = form.categoryId;
      if (form.scope === "referral") {
        payload.code = form.code.trim().toUpperCase() || undefined;
        payload.maxUses = form.maxUses === "" ? null : Number(form.maxUses);
      }

      if (form._id) await adminApi.patch(`/admin/offers/${form._id}`, payload);
      else await adminApi.post("/admin/offers", payload);
      setForm(null);
      setErrors({});
      setNotice(form._id ? "Offer updated" : "Offer created");
      reload();
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      if (fieldErrors) setErrors(fieldErrors);
      else setFormError(err.response?.data?.message || "Could not save the offer");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (offer) => {
    setError("");
    setNotice("");
    try {
      await adminApi.patch(`/admin/offers/${offer._id}/toggle`);
      setNotice(offer.isActive ? `${offer.title} disabled` : `${offer.title} enabled`);
      reload();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update the offer");
    }
  };

  const confirmRemove = async () => {
    if (!target) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await adminApi.delete(`/admin/offers/${target._id}`);
      setNotice(`${target.title} deleted`);
      setError("");
      setTarget(null);
      reload();
    } catch (err) {
      setDeleteError(err.response?.data?.message || "Could not delete the offer");
    } finally {
      setDeleteBusy(false);
    }
  };

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${label} copied`);
      setError("");
    } catch {
      setError(`Could not copy the ${label.toLowerCase()}`);
    }
  };

  const referralUrl = (token) =>
    token ? `${window.location.origin}/signup?ref=${encodeURIComponent(token)}` : "";

  const input = (name) =>
    `mt-1 h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-brand ${
      errors[name] ? "border-red-400" : "border-slate-200"
    }`;
  const fieldError = (name) =>
    errors[name] ? <span className="mt-1 block text-xs text-red-600">{errors[name]}</span> : null;

  return (
    <AdminShell title="Offers" subtitle="Product, category and referral offers">
      {(notice || error) && (
        <p
          role={error ? "alert" : undefined}
          className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${
            error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {error || notice}
        </p>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 p-4 md:p-5">
          <div className="flex flex-wrap gap-1.5">
            {["all", "product", "category", "referral"].map((scope) => (
              <button
                key={scope}
                type="button"
                onClick={() => setScopeFilter(scope)}
                aria-pressed={scopeFilter === scope}
                className={`h-9 rounded-lg px-3.5 text-xs font-semibold capitalize transition ${
                  scopeFilter === scope
                    ? "bg-brand text-white"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {scope === "all" ? "All offers" : `${scope} offers`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={openNew}
            className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Add offer
          </button>
        </div>

        {offers.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500">No offers yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3">Offer</th>
                  <th className="px-4 py-3">Scope</th>
                  <th className="px-4 py-3">Value</th>
                  <th className="px-4 py-3">Window</th>
                  <th className="px-4 py-3">Used</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr key={offer._id} className="border-t border-slate-100 align-top">
                    <td className="px-4 py-3">
                      <span className="font-semibold text-ink">{offer.title}</span>
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          statusTone[offer.status] || "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {offer.status}
                      </span>
                      {offer.description && (
                        <p className="text-xs text-slate-400">{offer.description}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="capitalize">{offer.scope}</span>
                      {offer.product?.name && (
                        <p className="text-xs text-slate-400">{offer.product.name}</p>
                      )}
                      {offer.category?.name && (
                        <p className="text-xs text-slate-400">{offer.category.name}</p>
                      )}
                      {offer.scope === "referral" && offer.code && (
                        <p className="text-xs font-semibold text-brand">{offer.code}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {offer.scope === "referral"
                        ? `₹${offer.value} wallet reward`
                        : offer.type === "flat"
                          ? `₹${offer.value} off`
                          : `${offer.value}% off`}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {displayDay(offer.startsAt)} – {displayDay(offer.endsAt)}
                    </td>
                    <td className="px-4 py-3">
                      {offer.usedCount}
                      {offer.maxUses ? ` / ${offer.maxUses}` : ""}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        {offer.scope === "referral" && offer.token && (
                          <button
                            type="button"
                            onClick={() => copy(referralUrl(offer.token), "Referral link")}
                            className="text-xs font-semibold text-brand"
                          >
                            Copy link
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(offer)}
                          className="text-xs font-semibold text-brand"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggle(offer)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600"
                        >
                          {offer.isActive ? "Disable" : "Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError("");
                            setTarget(offer);
                          }}
                          disabled={offer.usedCount > 0}
                          title={
                            offer.usedCount > 0
                              ? "Used offers can only be disabled"
                              : undefined
                          }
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
      </div>

      {form && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
          <form
            ref={formRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={form._id ? "Edit offer" : "New offer"}
            onSubmit={save}
            noValidate
            className="mx-auto w-full max-w-[620px] rounded-2xl bg-white p-6 shadow-xl outline-none"
          >
            <h2 className="text-lg font-bold text-ink">
              {form._id ? "Edit offer" : "New offer"}
            </h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Scope
                <select
                  value={form.scope}
                  onChange={set("scope")}
                  disabled={Boolean(form._id)}
                  className={`${input("scope")} disabled:bg-slate-50 disabled:text-slate-500`}
                >
                  <option value="product">Product offer</option>
                  <option value="category">Category offer</option>
                  <option value="referral">Referral offer</option>
                </select>
              </label>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Title
                  <input
                    value={form.title}
                    onChange={set("title")}
                    aria-invalid={Boolean(errors.title)}
                    className={input("title")}
                    placeholder="Monsoon sale"
                  />
                </label>
                {fieldError("title")}
              </div>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                Description
                <input value={form.description} onChange={set("description")} className={input("description")} />
              </label>

              {form.scope === "product" && (
                <div className="rounded-xl border border-slate-200 p-3 sm:col-span-2">
                  <p className="text-xs font-semibold text-slate-600">
                    Product{form.productName ? `: ${form.productName}` : ""}
                  </p>
                  <input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products"
                    aria-label="Search products"
                    className="mt-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand"
                  />
                  <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                    {products.map((product) => (
                      <button
                        key={product._id}
                        type="button"
                        onClick={() => {
                          setForm((f) => ({
                            ...f,
                            productId: product._id,
                            productName: product.name,
                          }));
                          setErrors((prev) => ({ ...prev, product: "" }));
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${
                          form.productId === product._id
                            ? "bg-brand/10 font-semibold text-brand"
                            : "text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <span>{product.name}</span>
                        <span className="text-xs text-slate-400">₹{product.price}</span>
                      </button>
                    ))}
                    {products.length === 0 && (
                      <p className="px-2 py-1 text-sm text-slate-400">No products found</p>
                    )}
                  </div>
                  {fieldError("product")}
                </div>
              )}

              {form.scope === "category" && (
                <div className="sm:col-span-2">
                  <p className="text-sm font-medium text-slate-700">Category</p>
                  <input
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Search categories"
                    aria-label="Search categories"
                    className="mt-1 mb-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand"
                  />
                  <select
                    aria-label="Category"
                    value={form.categoryId}
                    onChange={(e) => {
                      const chosen = categories.find((c) => c._id === e.target.value);
                      setForm((f) => ({
                        ...f,
                        categoryId: e.target.value,
                        categoryName: chosen?.name || "",
                      }));
                      setErrors((prev) => ({ ...prev, category: "" }));
                    }}
                    aria-invalid={Boolean(errors.category)}
                    className={`h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-brand ${
                      errors.category ? "border-red-400" : "border-slate-200"
                    }`}
                  >
                    <option value="">Choose a category</option>
                    {categories.map((category) => (
                      <option key={category._id} value={category._id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  {fieldError("category")}
                </div>
              )}

              {form.scope === "referral" ? (
                <>
                  <div>
                    <label className="text-sm font-medium text-slate-700">
                      Wallet reward (₹)
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={form.value}
                        onChange={set("value")}
                        aria-invalid={Boolean(errors.value)}
                        className={input("value")}
                      />
                    </label>
                    {fieldError("value")}
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700">
                      Referral code
                      <input
                        value={form.code}
                        onChange={set("code")}
                        aria-invalid={Boolean(errors.code)}
                        className={input("code")}
                        placeholder="Auto-generated if blank"
                      />
                    </label>
                    {fieldError("code")}
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700">
                      Max signups
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={form.maxUses}
                        onChange={set("maxUses")}
                        aria-invalid={Boolean(errors.maxUses)}
                        className={input("maxUses")}
                        placeholder="Unlimited"
                      />
                    </label>
                    {fieldError("maxUses")}
                    <p className="mt-1 text-[11px] text-slate-500">
                      Leave blank for unlimited. Set a cap to limit wallet reward exposure.
                    </p>
                  </div>
                  {form._id && form.token && (
                    <div className="rounded-xl border border-slate-200 p-3 sm:col-span-2">
                      <p className="text-xs font-semibold text-slate-600">Share this referral offer</p>
                      <p className="mt-2 break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                        {referralUrl(form.token)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => copy(referralUrl(form.token), "Referral link")}
                          className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                        >
                          Copy link
                        </button>
                        <button
                          type="button"
                          onClick={() => copy(form.code, "Referral code")}
                          className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                        >
                          Copy code
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <label className="text-sm font-medium text-slate-700">
                    Discount type
                    <select value={form.type} onChange={set("type")} className={input("type")}>
                      <option value="percent">Percent off</option>
                      <option value="flat">Flat ₹ off</option>
                    </select>
                  </label>
                  <div>
                    <label className="text-sm font-medium text-slate-700">
                      Value
                      <input
                        type="number"
                        min="1"
                        value={form.value}
                        onChange={set("value")}
                        aria-invalid={Boolean(errors.value)}
                        className={input("value")}
                      />
                    </label>
                    {fieldError("value")}
                  </div>
                </>
              )}

              {form.scope !== "referral" && (
                <p className="text-xs text-slate-500 sm:col-span-2">
                  The lowest price among the product&apos;s own sale, product offers and
                  category offers applies at checkout.
                </p>
              )}
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Starts
                  <input type="date" value={form.startsAt} onChange={set("startsAt")} className={input("startsAt")} />
                </label>
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700">
                  Ends
                  <input type="date" value={form.endsAt} onChange={set("endsAt")} className={input("endsAt")} />
                </label>
                {fieldError("dates")}
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={set("isActive")}
                  className="h-4 w-4 accent-brand"
                />
                Active
              </label>
            </div>

            {formError && (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
                {formError}
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <button
                type="submit"
                disabled={busy}
                className="h-11 flex-1 rounded-lg bg-brand text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Saving..." : "Save offer"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForm(null);
                  setErrors({});
                }}
                className="h-11 rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-600"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {target && (
        <ConfirmDialog
          danger
          title="Delete offer"
          message={`Delete "${target.title}"? This cannot be undone.`}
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
