import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../api/axios";
import ProductCard from "../components/ProductCard";
import SortDropdown from "../components/SortDropdown";
import PageLoader from "../components/PageLoader";

const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "latest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name_asc", label: "Name: A to Z" },
  { value: "name_desc", label: "Name: Z to A" },
];

const GROUPS = ["displayType", "refreshRate", "ram", "storage", "connectivity", "special"];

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

const parseList = (value) => (value ? value.split(",").filter(Boolean) : []);

function Chevron({ open }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-4 w-4 text-slate-400 transition ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function FilterSection({ title, open, onToggle, children }) {
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-between py-4 text-left">
        <span className="text-xs font-bold uppercase tracking-wide text-ink">{title}</span>
        <Chevron open={open} />
      </button>
      {open && <div className="pb-4">{children}</div>}
    </div>
  );
}

const PRICE_PRESETS = [
  { label: "Any price", min: "", max: "" },
  { label: "Under ₹25k", min: "", max: "25000" },
  { label: "₹25k to ₹50k", min: "25000", max: "50000" },
  { label: "₹50k to ₹1L", min: "50000", max: "100000" },
  { label: "Above ₹1L", min: "100000", max: "" },
];

function PriceFilter({ minPrice, maxPrice, onApply }) {
  const [min, setMin] = useState(minPrice);
  const [max, setMax] = useState(maxPrice);
  const applyPreset = (preset) => {
    setMin(preset.min);
    setMax(preset.max);
    onApply(preset.min, preset.max);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onApply(min, max);
      }}
    >
      <div className="mb-2 flex flex-wrap gap-1.5">
        {PRICE_PRESETS.map((preset) => {
          const active = String(minPrice || "") === preset.min && String(maxPrice || "") === preset.max;
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={active}
              onClick={() => applyPreset(preset)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${active ? "border-brand bg-brand/10 text-brand" : "border-slate-300 text-slate-600 hover:border-brand hover:text-brand"}`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <input type="number" min="0" value={min} onChange={(e) => setMin(e.target.value)} placeholder="Min" aria-label="Minimum price" autoComplete="off" className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand" />
        <span className="text-slate-400">-</span>
        <input type="number" min="0" value={max} onChange={(e) => setMax(e.target.value)} placeholder="Max" aria-label="Maximum price" autoComplete="off" className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand" />
      </div>
      <button type="submit" className="mt-2 h-8 w-full rounded-lg bg-brand text-xs font-semibold text-white hover:bg-brand-dark">Apply price</button>
    </form>
  );
}

const BATTERY_PRESETS = ["", "3000", "4000", "5000", "6000"];

function BatteryFilter({ value, onApply }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Minimum battery capacity">
      {BATTERY_PRESETS.map((preset) => {
        const active = String(value || "") === preset;
        return (
          <button
            key={preset || "any"}
            type="button"
            onClick={() => onApply(preset)}
            aria-pressed={active}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
              active
                ? "border-brand bg-brand/10 text-brand"
                : "border-slate-300 text-slate-600 hover:border-brand hover:text-brand"
            }`}
          >
            {preset ? `${preset}+` : "Any"}
          </button>
        );
      })}
    </div>
  );
}

const activeCountOf = (filters) =>
  (filters.category ? 1 : 0) +
  GROUPS.reduce((sum, group) => sum + (filters.selected?.[group]?.length || 0), 0) +
  (filters.minPrice || filters.maxPrice ? 1 : 0) +
  (filters.batteryMin ? 1 : 0);

function FilterPanel({ idPrefix, filters, categories, facets, onChange, showHeader = true, showClear = false, onClear }) {
  const [openSections, setOpenSections] = useState({ category: true, price: true, connectivity: true });
  const selected = filters.selected || {};
  const isOpen = (group) => openSections[group] ?? (selected[group]?.length > 0);
  const toggleSection = (group) =>
    setOpenSections((prev) => ({ ...prev, [group]: !(prev[group] ?? (selected[group]?.length > 0)) }));
  const toggle = (group, value) => {
    const val = String(value);
    const current = selected[group] || [];
    const next = current.includes(val) ? current.filter((v) => v !== val) : [...current, val];
    onChange({ ...filters, selected: { ...selected, [group]: next } });
  };
  const controlId = (group, value) => `${idPrefix}-${group}-${String(value).replace(/[^a-zA-Z0-9_-]/g, "-")}`;

  return (
    <div>
      {showHeader && (
        <div className="flex items-center justify-between border-b border-slate-100 py-4">
          <h2 id={`${idPrefix}-filters-title`} className="text-sm font-bold text-ink">Filters</h2>
          {showClear && (
            <button type="button" onClick={onClear} className="text-xs font-semibold text-brand">Clear all</button>
          )}
        </div>
      )}

      <FilterSection title="Category" open={isOpen("category")} onToggle={() => toggleSection("category")}>
        <div className="-mt-1 space-y-0.5" role="group" aria-label="Category">
          <button
            type="button"
            aria-pressed={!filters.category}
            onClick={() => onChange({ ...filters, category: "" })}
            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${!filters.category ? "bg-brand/5 font-semibold text-brand" : "text-slate-600 hover:bg-slate-50"}`}
          >
            <span aria-hidden="true" className={`h-3.5 w-3.5 rounded-full border ${!filters.category ? "border-brand bg-brand" : "border-slate-300"}`} />
            All products
          </button>
          {categories.map((c) => (
            <button
              key={c._id}
              type="button"
              aria-pressed={filters.category === c.slug}
              onClick={() => onChange({ ...filters, category: c.slug })}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${filters.category === c.slug ? "bg-brand/5 font-semibold text-brand" : "text-slate-600 hover:bg-slate-50"}`}
            >
              <span aria-hidden="true" className={`h-3.5 w-3.5 rounded-full border ${filters.category === c.slug ? "border-brand bg-brand" : "border-slate-300"}`} />
              {c.name}
            </button>
          ))}
        </div>
      </FilterSection>

      <FilterSection title="Price" open={isOpen("price")} onToggle={() => toggleSection("price")}>
        <PriceFilter
          key={`${idPrefix}-${filters.minPrice}-${filters.maxPrice}`}
          minPrice={filters.minPrice}
          maxPrice={filters.maxPrice}
          onApply={(min, max) => onChange({ ...filters, minPrice: min || "", maxPrice: max || "" })}
        />
      </FilterSection>

      {SECTIONS.map(([group, title]) => {
        const items = facets[group] || [];
        if (!items.length) return null;
        const activeCount = (selected[group] || []).length;
        return (
          <FilterSection
            key={group}
            title={activeCount ? `${title} (${activeCount})` : title}
            open={isOpen(group)}
            onToggle={() => toggleSection(group)}
          >
            <div className="max-h-44 space-y-0.5 overflow-y-auto pr-1" role="group" aria-label={title}>
              {items.map(({ value, count }) => {
                const checked = (selected[group] || []).includes(String(value));
                const id = controlId(group, value);
                return (
                  <label key={value} htmlFor={id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
                    <input id={id} type="checkbox" checked={checked} onChange={() => toggle(group, value)} className="h-4 w-4 accent-brand" />
                    <span className="flex-1">{labelOf(group, value)}</span>
                    <span className="text-xs text-slate-400">{count}</span>
                  </label>
                );
              })}
            </div>
          </FilterSection>
        );
      })}

      <FilterSection title="Battery" open={isOpen("battery")} onToggle={() => toggleSection("battery")}>
        <BatteryFilter value={filters.batteryMin} onApply={(value) => onChange({ ...filters, batteryMin: value || "" })} />
      </FilterSection>
    </div>
  );
}

export default function ProductListing() {
  const [params, setParams] = useSearchParams();
  const paramsKey = params.toString();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [facets, setFacets] = useState({});
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadedKey, setLoadedKey] = useState(null);
  const [reload, setReload] = useState(0);
  const filtersButtonRef = useRef(null);
  const drawerRef = useRef(null);
  const closeButtonRef = useRef(null);

  const hasLoaded = loadedKey !== null;
  const paramsChanged = hasLoaded && loadedKey !== paramsKey;
  const retry = () => {
    setLoading(true);
    setError("");
    setReload((n) => n + 1);
  };

  const query = params.get("search") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "featured";
  const page = Math.max(Number(params.get("page")) || 1, 1);
  const minPrice = params.get("minPrice") || "";
  const maxPrice = params.get("maxPrice") || "";
  const batteryMin = params.get("batteryMin") || "";
  const selected = Object.fromEntries(GROUPS.map((group) => [group, parseList(params.get(group))]));
  const currentFilters = { category, minPrice, maxPrice, batteryMin, selected };

  const updateParams = (updates, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === null || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    if (resetPage && !("page" in updates)) next.delete("page");
    setParams(next, { preventScrollReset: true });
  };

  useEffect(() => {
    let alive = true;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const p = new URLSearchParams(paramsKey);
        const request = {
          search: p.get("search") || "",
          category: p.get("category") || "",
          sort: p.get("sort") || "featured",
          minPrice: p.get("minPrice") || "",
          maxPrice: p.get("maxPrice") || "",
          batteryMin: p.get("batteryMin") || "",
          page: Math.max(Number(p.get("page")) || 1, 1),
          limit: 12,
        };
        for (const group of GROUPS) {
          if (p.get(group)) request[group] = p.get(group);
        }
        const { data } = await api.get("/products", { params: request });
        if (!alive) return;
        setProducts(data.products);
        setCategories((data.categories || []).filter((c) => c.slug !== "uncategorized"));
        setFacets(data.facets || {});
        setPagination(data.pagination);
        setLoadedKey(paramsKey);
      } catch (err) {
        if (alive) setError(err.response?.data?.message || "Could not load products");
      } finally {
        if (alive) setLoading(false);
      }
    };
    queueMicrotask(() => {
      if (alive) run();
    });
    return () => {
      alive = false;
    };
  }, [paramsKey, reload]);

  const applyFilters = (next) => {
    const paramsNext = new URLSearchParams(params);
    const setOrDelete = (key, value) => {
      if (value === undefined || value === null || value === "") paramsNext.delete(key);
      else paramsNext.set(key, String(value));
    };
    setOrDelete("category", next.category);
    setOrDelete("minPrice", next.minPrice);
    setOrDelete("maxPrice", next.maxPrice);
    setOrDelete("batteryMin", next.batteryMin);
    for (const group of GROUPS) {
      setOrDelete(group, (next.selected?.[group] || []).join(","));
    }
    paramsNext.delete("page");
    setParams(paramsNext, { preventScrollReset: true });
  };

  const toggle = (group, value) => {
    const val = String(value);
    const current = selected[group] || [];
    const next = current.includes(val) ? current.filter((v) => v !== val) : [...current, val];
    updateParams({ [group]: next.join(",") || undefined });
  };

  const openFilters = () => {
    setDraft({
      category,
      minPrice,
      maxPrice,
      batteryMin,
      selected: Object.fromEntries(GROUPS.map((group) => [group, [...(selected[group] || [])]])),
    });
    setShowFilters(true);
  };

  const closeDrawer = (restoreFocus = true) => {
    setShowFilters(false);
    if (restoreFocus) filtersButtonRef.current?.focus();
  };

  useEffect(() => {
    if (!showFilters) return undefined;
    closeButtonRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setShowFilters(false);
        filtersButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;
      const items = Array.from(
        drawerRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!drawerRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    const media = window.matchMedia?.("(min-width: 1024px)");
    const onResize = () => {
      if (media?.matches) setShowFilters(false);
    };
    media?.addEventListener?.("change", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      media?.removeEventListener?.("change", onResize);
      document.body.style.overflow = previousOverflow;
    };
  }, [showFilters]);

  const chips = [
    ...(query ? [{ key: "search", label: `"${query}"`, clear: () => updateParams({ search: undefined }) }] : []),
    ...GROUPS.flatMap((group) =>
      (selected[group] || []).map((value) => ({
        key: `${group}:${value}`,
        label: labelOf(group, value),
        clear: () => toggle(group, value),
      })),
    ),
    ...(category ? [{ key: "category", label: categories.find((c) => c.slug === category)?.name || category, clear: () => updateParams({ category: undefined }) }] : []),
    ...(minPrice || maxPrice ? [{ key: "price", label: `₹${minPrice || 0}–₹${maxPrice || "∞"}`, clear: () => updateParams({ minPrice: undefined, maxPrice: undefined }) }] : []),
    ...(batteryMin ? [{ key: "battery", label: `${batteryMin}mAh+`, clear: () => updateParams({ batteryMin: undefined }) }] : []),
  ];

  const clear = () => setParams({}, { preventScrollReset: true });
  const activeCategory = categories.find((c) => c.slug === category);
  const heading = query
    ? `Search results for "${query}"`
    : activeCategory
      ? activeCategory.name
      : "All products";
  const crumb = query ? "Search" : activeCategory?.name;
  const filterCount = activeCountOf(currentFilters);

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-4 md:px-8 md:py-5 xl:px-10">
      <nav className="text-xs text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand">Home</Link>
        <span className="mx-2" aria-hidden="true">/</span>
        {crumb ? (
          <>
            <Link to="/products" className="hover:text-brand">Products</Link>
            <span className="mx-2" aria-hidden="true">/</span>
            <span className="text-slate-700" aria-current="page">{crumb}</span>
          </>
        ) : (
          <span className="text-slate-700" aria-current="page">Products</span>
        )}
      </nav>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink md:text-3xl">{heading}</h1>
          {hasLoaded && !paramsChanged && (
            <p className="mt-1 text-sm text-slate-500">
              {error
                ? "Showing previous results"
                : `${pagination.total} ${pagination.total === 1 ? "product" : "products"} available`}
            </p>
          )}
        </div>
        <SortDropdown value={sort} options={SORTS} onChange={(value) => updateParams({ sort: value === "featured" ? undefined : value })} />
      </div>

      <div className="mt-3 lg:hidden">
        <button
          ref={filtersButtonRef}
          type="button"
          onClick={openFilters}
          aria-expanded={showFilters}
          aria-haspopup="dialog"
          aria-controls="filter-drawer"
          className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"
        >
          Filters{filterCount > 0 ? ` (${filterCount})` : ""}
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-6 lg:flex-row">
        <aside className="hidden w-full shrink-0 lg:sticky lg:top-[118px] lg:block lg:w-60 lg:self-start">
          <div className="rounded-2xl border border-slate-200/80 bg-white px-4 shadow-sm">
            <FilterPanel
              idPrefix="desktop"
              filters={currentFilters}
              categories={categories}
              facets={facets}
              onChange={applyFilters}
              showHeader
              showClear={chips.length > 0}
              onClear={clear}
            />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {chips.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {chips.map((chip) => (
                <button key={chip.key} type="button" onClick={chip.clear} aria-label={`Remove ${chip.label}`} className="flex items-center gap-1 rounded-full border border-brand/30 bg-brand/5 px-3 py-1 text-xs font-medium text-brand hover:bg-brand/10">
                  {chip.label} <span aria-hidden="true">✕</span>
                </button>
              ))}
            </div>
          )}

          {error && (!hasLoaded || paramsChanged) ? (
            <div role="alert" className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
              <p className="text-sm text-red-600">{error}</p>
              <button
                type="button"
                onClick={retry}
                className="mt-4 h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <PageLoader label="Loading products" />
          ) : (
            <>
              {error && (
                <p
                  role="alert"
                  className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600"
                >
                  <span>{error}. Showing previous results.</span>
                  <button
                    type="button"
                    onClick={retry}
                    className="font-semibold underline"
                  >
                    Retry
                  </button>
                </p>
              )}
              {error && products.length === 0 ? null : products.length === 0 ? (
                <div className="py-20 text-center">
                  <p className="text-sm text-slate-500">
                    {query ? `No products match "${query}"` : "No products match these filters"}
                  </p>
                  {chips.length > 0 && (
                    <button
                      type="button"
                      onClick={clear}
                      className="mt-4 h-11 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <h2 className="sr-only">Products</h2>
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
                    {products.map((product) => (
                      <ProductCard key={product._id} product={product} />
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {!loading && !error && products.length > 0 && (
            <div className="mt-8 flex items-center justify-center gap-4">
              <button onClick={() => updateParams({ page: page - 1 }, false)} disabled={page <= 1} className="h-10 rounded-lg border border-slate-200 bg-white px-5 text-sm font-medium text-slate-600 disabled:opacity-40">Previous</button>
              <span className="text-sm text-slate-500">Page {pagination.page} of {pagination.totalPages}</span>
              <button onClick={() => updateParams({ page: page + 1 }, false)} disabled={page >= pagination.totalPages} className="h-10 rounded-lg border border-slate-200 bg-white px-5 text-sm font-medium text-slate-600 disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      </div>

      {showFilters && draft && (
        <div className="lg:hidden">
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => closeDrawer()}
            className="fixed inset-0 z-40 cursor-default bg-slate-900/40"
          />
          <div
            ref={drawerRef}
            id="filter-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-filters-title"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
              <h2 id="mobile-filters-title" className="text-sm font-bold text-ink">Filters</h2>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => closeDrawer()}
                aria-label="Close filters"
                className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
              <FilterPanel
                idPrefix="mobile"
                filters={draft}
                categories={categories}
                facets={facets}
                onChange={setDraft}
                showHeader={false}
              />
            </div>
            <div className="flex gap-3 border-t border-slate-200 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              <button
                type="button"
                onClick={() => {
                  clear();
                  closeDrawer();
                }}
                disabled={chips.length === 0}
                className="h-11 flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 disabled:opacity-40"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  applyFilters(draft);
                  closeDrawer();
                }}
                className="h-11 flex-[2] rounded-xl bg-brand text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
