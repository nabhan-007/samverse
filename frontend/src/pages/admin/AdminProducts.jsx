import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { rupees } from "../../utils/money";

const PAGE_SIZES = [10, 25, 50];

const joined = (value) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const Chevron = ({ dir }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d={dir === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
  </svg>
);

function Pager({ limit, onLimit, page, totalPages, total, from, to, loading, onPrev, onNext }) {
  return (
    <div className="flex items-center gap-3">
      <select
        value={limit}
        onChange={(e) => onLimit(Number(e.target.value))}
        aria-label="Products per page"
        className="h-9 min-w-[74px] rounded-lg border border-slate-200 bg-white pl-3 pr-2 text-sm font-medium text-slate-700 outline-none focus:border-brand"
      >
        {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
      <p className="text-sm text-slate-500">{total === 0 ? "0" : `${from} – ${to}`} of {total}</p>
      <div className="flex items-center gap-1">
        <button onClick={onPrev} disabled={page <= 1 || loading} aria-label="Previous page" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30">
          <Chevron dir="left" />
        </button>
        <button onClick={onNext} disabled={page >= totalPages || loading} aria-label="Next page" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30">
          <Chevron dir="right" />
        </button>
      </div>
    </div>
  );
}

function StatusToggle({ product, onToggle }) {
  const active = product.status === "active";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={`${active ? "Unlist" : "List"} ${product.name}`}
      onClick={() => onToggle(product)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${active ? "bg-brand" : "bg-slate-300"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${active ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}


export default function AdminProducts() {
  const location = useLocation();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [dealNames, setDealNames] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [hideBanners, setHideBanners] = useState({ deal: false, low: false });
  const [catFilter, setCatFilter] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [view, setView] = useState("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data } = await adminApi.get("/admin/categories", { params: { limit: 50, status: "active" } });
        if (alive) setCategories(data.categories.filter((c) => c.status === "active"));
      } catch { /* the form will show an empty select */ }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await adminApi.get("/admin/products", {
          params: { search: query, page, limit, status: view, category: catFilter || undefined, stockMode: stockFilter !== "all" ? stockFilter : undefined },
        });
        if (!alive) return;
        setProducts(data.products);
        setPagination(data.pagination);
        setDealNames(data.dealNames || []);
        setLowStock(data.lowStock || []);
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load products");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [query, page, limit, view, refresh, catFilter, stockFilter]);

  const reload = () => setRefresh((n) => n + 1);

  const resetFilters = () => {
    setCatFilter("");
    setStockFilter("all");
    setSearch("");
    setQuery("");
    setPage(1);
  };

  const toggleStatus = async (product) => {
    const next = product.status === "active" ? "unlisted" : "active";
    try {
      await adminApi.patch(`/admin/products/${product._id}/status`, { status: next });
      setProducts((list) => list.map((p) => (p._id === product._id ? { ...p, status: next } : p)));
    } catch (err) {
      setError(err.response?.data?.message || "Could not update status");
    }
  };
  const categoryName = (id) => categories.find((c) => c._id === id)?.name || "No category";

  const runAction = async () => {
    const { product, action } = target;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "delete") {
        await adminApi.delete(`/admin/products/${product._id}`);
        setNotice(`${product.name} was deleted`);
        if (products.length === 1 && page > 1) setPage(page - 1);
        else reload();
      } else {
        await adminApi.patch(`/admin/products/${product._id}/restore`);
        setNotice(`${product.name} is active again`);
        reload();
      }
      setTarget(null);
    } catch (err) {
      setError(err.response?.data?.message || "Could not update the product");
    } finally {
      setBusy(false);
    }
  };

  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);
  const pager = (
    <Pager limit={limit} onLimit={(v) => { setLimit(v); setPage(1); }} page={page} totalPages={pagination.totalPages}
      total={pagination.total} from={from} to={to} loading={loading}
      onPrev={() => setPage((p) => Math.max(p - 1, 1))} onNext={() => setPage((p) => p + 1)} />
  );

  return (
    <AdminShell title="Product management" subtitle="Catalogue, images and pricing">
      {(notice || error) && (
        <p className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`}>
          {error || notice}
        </p>
      )}
      {dealNames.length > 1 && !hideBanners.deal && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4" role="status">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-amber-900">Multiple Deal of the Day products</p>
              <p className="mt-0.5 text-xs text-amber-800">Only the deal ending soonest shows on the home page.</p>
            </div>
            <button type="button" aria-label="Dismiss" onClick={() => setHideBanners((b) => ({ ...b, deal: true }))} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-amber-200 bg-white text-xs text-amber-800">✕</button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {dealNames.map((name) => (
              <span key={name} className="rounded-full border border-amber-200 bg-white px-2.5 py-1 text-xs font-medium text-amber-900">{name}</span>
            ))}
          </div>
        </div>
      )}
      {lowStock.length > 0 && !hideBanners.low && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50/60 p-4" role="status">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-red-900">Low stock (5 or fewer)</p>
              <p className="mt-0.5 text-xs text-red-700">These products need a restock soon.</p>
            </div>
            <button type="button" aria-label="Dismiss" onClick={() => setHideBanners((b) => ({ ...b, low: true }))} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-red-200 bg-white text-xs text-red-700">✕</button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {lowStock.map((p) => (
              <span key={p.name} className="rounded-full border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-800">{p.name} <b>· {p.stock} left</b></span>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col flex-wrap gap-3 border-b border-slate-200/80 p-4 sm:flex-row sm:items-center md:p-5">
          <div className="relative w-full min-w-[200px] flex-1 sm:max-w-[360px]">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products" className="h-11 w-full rounded-xl border border-slate-200 pl-4 pr-10 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15" />
            {search && <button onClick={() => { setSearch(""); setQuery(""); setPage(1); }} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">✕</button>}
          </div>
          <select value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }} aria-label="Filter by category" className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none focus:border-brand">
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <select value={stockFilter} onChange={(e) => { setStockFilter(e.target.value); setPage(1); }} aria-label="Filter by stock" className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none focus:border-brand">
            <option value="all">All Stock</option>
            <option value="in">In stock</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
          </select>
          {(catFilter || stockFilter !== "all") && (
            <button type="button" onClick={resetFilters} className="h-11 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50">Reset</button>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => { setView((v) => (v === "active" ? "deleted" : "active")); setPage(1); }} className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
              {view === "active" ? "View deleted" : "View active"}
            </button>
            {view === "active" && (
              <Link to="/admin/products/new" className="h-9 rounded-lg bg-brand px-4 text-sm font-semibold leading-9 text-white hover:bg-brand-dark">Add product</Link>
            )}
            {pager}
          </div>
        </div>

        {loading ? (
          <PageLoader label="Loading products" className="px-4 py-16" />
        ) : products.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500">{query ? `No products match "${query}"` : "No products here"}</p>
        ) : (
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.07em] text-slate-400">
                <tr><th className="px-4 py-3 font-semibold">Product</th><th className="px-4 py-3 font-semibold">Category</th><th className="px-4 py-3 font-semibold">Price</th><th className="px-4 py-3 font-semibold">Stock</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 text-right font-semibold">Action</th></tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product._id} className="border-t border-slate-100 hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {product.images[0] && <img src={product.images[0].url} alt="" className="h-10 w-10 rounded-lg border border-slate-200 bg-white object-contain p-0.5" />}
                        <div><p className="font-medium text-slate-900">{product.name}</p><p className="text-xs text-slate-400">{product.images.length} images · {joined(product.createdAt)}{product.homePlacement && product.homePlacement !== "none" ? ` · ${product.homePlacement}` : ""}{product.codEligible ? " · COD" : ""}</p></div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{categoryName(product.category)}</td>
                    <td className="px-4 py-3 text-slate-600">{rupees(product.price)} <span className="text-xs text-slate-400 line-through">{rupees(product.mrp)}</span>{product.salePrice ? <span className="block text-xs font-medium text-emerald-600">On sale at {rupees(product.salePrice)}</span> : null}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <span className="flex items-center gap-2">
                        {product.stock}
                        {product.stock === 0 ? (
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600">Out of Stock</span>
                        ) : product.stock <= 5 ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">Low Stock</span>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {view === "active" && (
                        <span className="flex items-center gap-2">
                          <StatusToggle product={product} onToggle={toggleStatus} />
                          <span className={`text-xs font-medium ${product.status === "active" ? "text-emerald-600" : "text-slate-400"}`}>{product.status === "active" ? "Active" : "Unlisted"}</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {view === "deleted" ? (
                          <button onClick={() => setTarget({ product, action: "restore" })} className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-700">Restore</button>
                        ) : (
                          <>
                            <Link to={`/admin/products/${product._id}`} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-brand">Edit</Link>
                            <button onClick={() => setTarget({ product, action: "delete" })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-400 hover:text-red-700">Delete</button>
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
          {products.map((product) => (
            <div key={product._id} className="flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                {product.images[0] && <img src={product.images[0].url} alt="" className="h-10 w-10 rounded-lg border border-slate-200 bg-white object-contain p-0.5" />}
                <div className="min-w-0"><p className="truncate font-semibold text-slate-900">{product.name}</p><p className="text-xs text-slate-500">{rupees(product.price)} · {product.stock} in stock</p></div>
              </div>
              <div className="flex shrink-0 gap-2">
                {view === "deleted" ? (
                  <button onClick={() => setTarget({ product, action: "restore" })} className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-700">Restore</button>
                ) : (
                  <>
                    <StatusToggle product={product} onToggle={toggleStatus} />
                    <Link to={`/admin/products/${product._id}`} className="px-2 text-xs font-semibold text-brand">Edit</Link>
                    <button onClick={() => setTarget({ product, action: "delete" })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600">Delete</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200/80 px-4 py-3 md:px-5">
          <button onClick={() => setPage((p) => Math.max(p - 1, 1))} disabled={page <= 1 || loading} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40">Previous</button>
          <button onClick={() => setPage((p) => p + 1)} disabled={page >= pagination.totalPages || loading} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40">Next</button>
        </div>
      </div>

      {target && (
        <ConfirmDialog
          danger={target.action === "delete"}
          title={target.action === "delete" ? "Delete this product?" : "Restore this product?"}
          message={target.action === "delete" ? `${target.product.name} will be hidden from shoppers and cannot be bought. You can restore it later.` : `${target.product.name} will be visible again.`}
          confirmLabel={target.action === "delete" ? "Delete product" : "Restore"}
          busy={busy}
          onConfirm={runAction}
          onClose={() => setTarget(null)}
        />
      )}
    </AdminShell>
  );
}
