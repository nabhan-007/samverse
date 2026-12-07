import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api, { assetUrl } from "../api/axios";

const SORTS = [
  ["latest", "Newest first"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
  ["name_asc", "Name: A to Z"],
  ["name_desc", "Name: Z to A"],
];

const EMPTY = {
  displayType: [], refreshRate: [], ram: [], storage: [], connectivity: [], special: [],
};

const SECTIONS = [
  ["connectivity", "Connectivity"],
  ["displayType", "Display type"],
  ["refreshRate", "Refresh rate"],
  ["ram", "RAM"],
  ["storage", "Storage"],
  ["special", "Special features"],
];

const labelOf = (group, value) =>
  group === "refreshRate" ? `${value}Hz`
  : group === "ram" ? `${value} GB RAM`
  : group === "storage" ? `${value >= 1024 ? `${value / 1024} TB` : `${value} GB`}`
  : String(value);

export default function ProductListing() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [facets, setFacets] = useState({});
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [params] = useSearchParams();
  const [category, setCategory] = useState(params.get("category") || "");
  const [sort, setSort] = useState("latest");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [range, setRange] = useState({ min: "", max: "" });
  const [batteryMin, setBatteryMin] = useState("");
  const [activeBattery, setActiveBattery] = useState("");
  const [selected, setSelected] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
        const request = {
          search: query, category, sort,
          minPrice: range.min, maxPrice: range.max,
          batteryMin: activeBattery,
          page, limit: 12,
        };
        for (const [group, values] of Object.entries(selected)) {
          if (values.length) request[group] = values.join(",");
        }
        const { data } = await api.get("/products", { params: request });
        if (!alive) return;
        setProducts(data.products);
        setCategories(data.categories);
        setFacets(data.facets || {});
        setPagination(data.pagination);
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load products");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [query, category, sort, range, activeBattery, selected, page]);

  const toggle = (group, value) => {
    const val = String(value);
    setSelected((prev) => ({
      ...prev,
      [group]: prev[group].includes(val)
        ? prev[group].filter((v) => v !== val)
        : [...prev[group], val],
    }));
    setPage(1);
  };

  const chips = [
    ...Object.entries(selected).flatMap(([group, values]) =>
      values.map((value) => ({ key: `${group}:${value}`, label: labelOf(group, value), clear: () => toggle(group, value) }))),
    ...(category ? [{ key: "category", label: categories.find((c) => c._id === category)?.name || "Category", clear: () => setCategory("") }] : []),
    ...(range.min || range.max ? [{ key: "price", label: `₹${range.min || 0}–₹${range.max || "∞"}`, clear: () => { setMinPrice(""); setMaxPrice(""); setRange({ min: "", max: "" }); } }] : []),
    ...(activeBattery ? [{ key: "battery", label: `${activeBattery}mAh+`, clear: () => { setBatteryMin(""); setActiveBattery(""); } }] : []),
  ];

  const clear = () => {
    setSearch(""); setQuery(""); setCategory(""); setSort("latest");
    setMinPrice(""); setMaxPrice(""); setRange({ min: "", max: "" });
    setBatteryMin(""); setActiveBattery(""); setSelected(EMPTY); setPage(1);
  };

  const sidebar = (
    <aside className="w-full shrink-0 lg:w-56">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-ink">Filters</h2>
          {chips.length > 0 && <button onClick={clear} className="text-xs font-semibold text-brand">Clear all</button>}
        </div>

        <fieldset className="border-b border-slate-100 py-4 first:pt-0">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-ink">Category</legend>
          <button onClick={() => { setCategory(""); setPage(1); }} className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${!category ? "bg-brand/5 font-semibold text-brand" : "text-slate-600 hover:bg-slate-50"}`}>
            <span className={`h-3.5 w-3.5 rounded-full border ${!category ? "border-brand bg-brand" : "border-slate-300"}`} />
            All products
          </button>
          {categories.map((c) => (
            <button key={c._id} onClick={() => { setCategory(c._id); setPage(1); }} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${category === c._id ? "bg-brand/5 font-semibold text-brand" : "text-slate-600 hover:bg-slate-50"}`}>
              <span className={`h-3.5 w-3.5 rounded-full border ${category === c._id ? "border-brand bg-brand" : "border-slate-300"}`} />
              {c.name}
            </button>
          ))}
        </fieldset>

        <fieldset className="border-b border-slate-100 py-4">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-ink">Price</legend>
          <div className="flex items-center gap-2">
            <input type="number" min="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="Min" aria-label="Minimum price" className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand" />
            <span className="text-slate-400">–</span>
            <input type="number" min="0" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Max" aria-label="Maximum price" className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand" />
          </div>
          <button onClick={() => { setRange({ min: minPrice, max: maxPrice }); setPage(1); }} className="mt-2 h-8 w-full rounded-lg bg-brand text-xs font-semibold text-white hover:bg-brand-dark">Apply</button>
        </fieldset>

        {SECTIONS.map(([group, title]) => {
          const items = facets[group] || [];
          if (!items.length) return null;
          return (
            <fieldset key={group} className="border-b border-slate-100 py-4 last:border-0">
              <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-ink">{title}</legend>
              <div className="max-h-44 space-y-0.5 overflow-y-auto pr-1">
                {items.map(({ value, count }) => {
                  const checked = selected[group].includes(String(value));
                  return (
                    <label key={value} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm text-slate-600 hover:bg-slate-50">
                      <input type="checkbox" checked={checked} onChange={() => toggle(group, value)} className="h-4 w-4 accent-brand" />
                      <span className="flex-1">{labelOf(group, value)}</span>
                      <span className="text-xs text-slate-400">{count}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        <fieldset className="py-4">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-ink">Battery</legend>
          <div className="flex gap-2">
            <input type="number" min="0" value={batteryMin} onChange={(e) => setBatteryMin(e.target.value)} placeholder="mAh and above" aria-label="Minimum battery capacity" className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand" />
            <button onClick={() => { setActiveBattery(batteryMin); setPage(1); }} className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark">Go</button>
          </div>
        </fieldset>
      </div>
    </aside>
  );

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 md:px-8">
      <nav className="text-xs text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand">Home</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">Products</span>
      </nav>
      <h1 className="mt-3 text-2xl font-bold text-ink md:text-3xl">All products</h1>
      <p className="mt-1 text-sm text-slate-500">
        {pagination.total} {pagination.total === 1 ? "product" : "products"} available
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Galaxy phones, tablets, watches..."
            aria-label="Search products"
            className="h-11 w-full rounded-xl border border-slate-200 pl-4 pr-10 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          {search && (
            <button onClick={() => { setSearch(""); setQuery(""); setPage(1); }} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">✕</button>
          )}
        </div>
        <button onClick={() => setShowFilters((v) => !v)} className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 lg:hidden">
          {showFilters ? "Hide filters" : "Filters"}
        </button>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          Sort by
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sort products" className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand">
            {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-5 flex gap-6">
        <div className={`${showFilters ? "block" : "hidden"} lg:block`}>{sidebar}</div>

        <div className="min-w-0 flex-1">
          {chips.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {chips.map((chip) => (
                <button key={chip.key} onClick={chip.clear} className="flex items-center gap-1 rounded-full border border-brand/30 bg-brand/5 px-3 py-1 text-xs font-medium text-brand hover:bg-brand/10">
                  {chip.label} <span aria-hidden="true">✕</span>
                </button>
              ))}
            </div>
          )}

          {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}

          {loading ? (
            <p className="py-20 text-center text-sm text-slate-500">Loading products...</p>
          ) : products.length === 0 ? (
            <p className="py-20 text-center text-sm text-slate-500">
              {query ? `No products match "${query}"` : "No products match these filters"}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <Link key={product._id} to={`/products/${product._id}`} className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <div className="relative aspect-square overflow-hidden bg-slate-50 p-4">
                    <img src={assetUrl(product.images[0]?.url)} alt={product.name} loading="lazy" className="h-full w-full object-contain transition duration-300 group-hover:scale-105" />
                    {product.discountPercent > 0 && (
                      <span className="absolute left-2 top-2 rounded-full bg-[#c1121f] px-2 py-0.5 text-[10px] font-bold text-white">{product.discountPercent}% off</span>
                    )}
                    {product.stock === 0 && (
                      <span className="absolute bottom-2 left-2 rounded-full bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white">Out of stock</span>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="truncate text-xs text-slate-400">{product.categoryName}</p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-ink">{product.name}</p>
                    {product.rating?.count > 0 && (
                      <p className="mt-1 text-xs text-slate-500">★ {product.rating.average} ({product.rating.count})</p>
                    )}
                    <p className="mt-1.5 text-sm">
                      <span className="font-bold text-brand">₹{product.price}</span>
                      {product.mrp > product.price && <span className="ml-2 text-xs text-slate-400 line-through">₹{product.mrp}</span>}
                    </p>
                    {product.codEligible && <p className="mt-1 text-[10px] font-medium text-emerald-700">Cash on delivery</p>}
                  </div>
                </Link>
              ))}
            </div>
          )}

          {!loading && products.length > 0 && (
            <div className="mt-8 flex items-center justify-center gap-4">
              <button onClick={() => setPage((p) => Math.max(p - 1, 1))} disabled={page <= 1} className="h-10 rounded-lg border border-slate-200 bg-white px-5 text-sm font-medium text-slate-600 disabled:opacity-40">Previous</button>
              <span className="text-sm text-slate-500">Page {pagination.page} of {pagination.totalPages}</span>
              <button onClick={() => setPage((p) => p + 1)} disabled={page >= pagination.totalPages} className="h-10 rounded-lg border border-slate-200 bg-white px-5 text-sm font-medium text-slate-600 disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
