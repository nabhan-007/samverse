import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import { rupees } from "../../utils/money";

const PAGE_SIZES = [10, 25, 50];

const STOCK_FILTERS = [
  { value: "", label: "All stock levels" },
  { value: "low", label: "Low stock (5 or fewer)" },
  { value: "out", label: "Out of stock" },
];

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

const saveProductStock = (product, stock) =>
  adminApi
    .patch(`/admin/products/${product._id}/stock`, { stock })
    .then(({ data }) => data.product);

const saveVariantStock = (product, variant, stock) =>
  adminApi
    .patch(`/admin/products/${product._id}/variants/${variant._id}/stock`, { stock })
    .then(({ data }) => data.product);

function StockBox({ stock, label, onSave, onSaved, onError, width = "w-20" }) {
  const [draft, setDraft] = useState(null);
  const [state, setState] = useState("idle");
  const value = draft ?? String(stock);

  const save = async () => {
    if (draft === null || draft === String(stock)) {
      setDraft(null);
      return;
    }
    const next = Number(draft);
    if (draft.trim() === "" || !Number.isInteger(next) || next < 0) {
      setDraft(null);
      onError("Stock must be a whole number, 0 or more");
      return;
    }

    setState("saving");
    try {
      onSaved(await onSave(next));
      setState("saved");
      setDraft(null);
      setTimeout(() => setState("idle"), 1500);
    } catch (err) {
      setState("idle");
      setDraft(null);
      onError(err.response?.data?.message || "Could not save that stock");
    }
  };

  return (
    <span className="inline-flex items-center gap-2">
      <input
        type="number"
        min="0"
        step="1"
        value={value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        aria-label={label}
        className={`h-9 ${width} rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-900 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15`}
      />
      {state === "saving" && <span className="text-xs text-slate-400">Saving...</span>}
      {state === "saved" && <span className="text-xs font-medium text-emerald-600">Saved</span>}
    </span>
  );
}

const StockBadge = ({ stock }) => {
  if (stock === 0) {
    return (
      <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600">Out of stock</span>
    );
  }
  if (stock <= 5) {
    return (
      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">Low</span>
    );
  }
  return null;
};

function StockCell({ product, onSaved, onError }) {
  if (product.variantCount > 1) {
    return (
      <div className="min-w-[9.5rem]">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-700">{product.stock}</span>
          <span className="text-[11px] font-medium text-slate-400">{product.variantCount} options</span>
          <StockBadge stock={product.stock} />
        </div>
        <details className="mt-1">
          <summary className="cursor-pointer select-none text-xs font-semibold text-brand hover:underline">
            Edit options
          </summary>
          <ul className="mt-2 space-y-2">
            {product.variants.map((variant) => (
              <li key={variant._id} className="flex items-center gap-3">
                <span className="w-14 shrink-0 truncate text-xs text-slate-500" title={variant.label}>
                  {variant.label}
                </span>
                <StockBox
                  stock={variant.stock}
                  label={`Stock for ${product.name}, ${variant.label}`}
                  width="w-16"
                  onSave={(next) => saveVariantStock(product, variant, next)}
                  onSaved={(updated) => onSaved(updated, "Option stock updated")}
                  onError={onError}
                />
              </li>
            ))}
          </ul>
        </details>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <StockBox
        stock={product.stock}
        label={`Stock for ${product.name}`}
        onSave={(next) => saveProductStock(product, next)}
        onSaved={(updated) => onSaved(updated, `${updated.name} stock is now ${updated.stock}`)}
        onError={onError}
      />
      <StockBadge stock={product.stock} />
    </div>
  );
}

function Pager({ limit, onLimit, page, totalPages, total, from, to, loading, onPrev, onNext }) {
  return (
    <div className="flex items-center gap-3">
      <select
        value={limit}
        onChange={(e) => onLimit(Number(e.target.value))}
        aria-label="Products per page"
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

export default function AdminInventory() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [stockMode, setStockMode] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    adminApi
      .get("/admin/categories", { params: { limit: 50, status: "active" } })
      .then(({ data }) => setCategories(data.categories.filter((c) => c.status === "active")))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;

    (async () => {
      setLoading(true);
      setError("");
      setNotice("");
      try {
        const { data } = await adminApi.get("/admin/products", {
          params: { search: query, page, limit, status: "active", stockMode: stockMode || undefined },
        });
        if (!alive) return;
        setProducts(data.products);
        setPagination(data.pagination);
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load inventory");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [query, stockMode, page, limit]);

  const filtered = Boolean(query || stockMode);

  const categoryName = (id) => categories.find((c) => c._id === id)?.name || "No category";

  const clearFilters = () => {
    setSearch("");
    setQuery("");
    setStockMode("");
    setPage(1);
  };

  const onSaved = (product, message) => {
    setProducts((rows) => rows.map((row) => (row._id === product._id ? product : row)));
    setNotice(message);
  };

  const onRowError = (message) => {
    setNotice("");
    setError(message);
  };

  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <AdminShell title="Inventory" subtitle="Stock levels across every active product">
      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}
      {notice && (
        <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">{notice}</p>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 md:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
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
                placeholder="Search products by name"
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
              value={stockMode}
              onChange={(e) => {
                setStockMode(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by stock level"
              className="h-11 shrink-0 rounded-xl border border-slate-200 bg-white pl-3 pr-8 text-sm font-medium text-slate-700 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            >
              {STOCK_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {filtered ? (
              <button onClick={clearFilters} className="text-sm font-semibold text-brand hover:underline">
                Clear filters
              </button>
            ) : (
              <p className="text-sm text-slate-400">Every active product</p>
            )}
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
          </div>
        </div>

        {loading ? (
          <PageLoader label="Loading inventory" className="px-4 py-16" />
        ) : products.length === 0 ? (
          <div className="px-4 py-16 text-center">
            <p className="text-sm text-slate-500">
              {filtered ? "No products match those filters" : "No products yet"}
            </p>
            {filtered && (
              <button
                onClick={clearFilters}
                className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.07em] text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Price</th>
                    <th className="px-4 py-3 font-semibold">Stock</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product._id} className="border-t border-slate-100 hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {product.images?.[0] && (
                            <img
                              src={product.images[0].url}
                              alt=""
                              className="h-10 w-10 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                            />
                          )}
                          <p className="font-medium text-slate-900">{product.name}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{categoryName(product.category)}</td>
                      <td className="px-4 py-3 text-slate-600">{rupees(product.price)}</td>
                      <td className="px-4 py-3">
                        <StockCell product={product} onSaved={onSaved} onError={onRowError} />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-medium ${
                            product.status === "active" ? "text-emerald-600" : "text-slate-400"
                          }`}
                        >
                          {product.status === "active" ? "Active" : "Unlisted"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">
                          <Link
                            to={`/admin/products/${product._id}`}
                            className="rounded-lg px-2 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10"
                          >
                            Edit product
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {products.map((product) => (
                <div key={product._id} className="p-4">
                  <Link to={`/admin/products/${product._id}`} className="block">
                    <p className="font-semibold text-slate-900">{product.name}</p>
                    <p className="text-xs text-slate-500">
                      {categoryName(product.category)} · {rupees(product.price)}
                    </p>
                  </Link>
                  <div className="mt-3">
                    <StockCell product={product} onSaved={onSaved} onError={onRowError} />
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
    </AdminShell>
  );
}
