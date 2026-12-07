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

export default function ProductListing() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [params] = useSearchParams();
  const [category, setCategory] = useState(params.get("category") || "");
  const [sort, setSort] = useState("latest");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [range, setRange] = useState({ min: "", max: "" });
  const [page, setPage] = useState(1);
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
        const { data } = await api.get("/products", {
          params: {
            search: query,
            category,
            sort,
            minPrice: range.min,
            maxPrice: range.max,
            page,
            limit: 12,
          },
        });
        if (!alive) return;
        setProducts(data.products);
        setCategories(data.categories);
        setPagination(data.pagination);
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load products");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [query, category, sort, range, page]);

  const clear = () => {
    setSearch("");
    setQuery("");
    setCategory("");
    setSort("latest");
    setMinPrice("");
    setMaxPrice("");
    setRange({ min: "", max: "" });
    setPage(1);
  };

  const hasFilters = Boolean(query || category || sort !== "latest" || range.min || range.max);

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

      <div className="mt-6 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2 lg:col-span-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="h-11 w-full rounded-xl border border-slate-200 pl-4 pr-10 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
            {search && (
              <button onClick={() => { setSearch(""); setQuery(""); setPage(1); }} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">✕</button>
            )}
          </div>
          <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} aria-label="Filter by category" className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sort products" className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand">
            {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-500">Min price
            <input type="number" min="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className="mt-1 h-9 w-28 rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand" />
          </label>
          <label className="text-xs font-medium text-slate-500">Max price
            <input type="number" min="0" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="mt-1 h-9 w-28 rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand" />
          </label>
          <button onClick={() => { setRange({ min: minPrice, max: maxPrice }); setPage(1); }} className="h-9 rounded-lg bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-dark">Apply price</button>
          {hasFilters && <button onClick={clear} className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-600 hover:bg-slate-50">Clear all</button>}
        </div>
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="py-20 text-center text-sm text-slate-500">Loading products...</p>
      ) : products.length === 0 ? (
        <p className="py-20 text-center text-sm text-slate-500">
          {query ? `No products match "${query}"` : "No products yet"}
        </p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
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
  );
}
