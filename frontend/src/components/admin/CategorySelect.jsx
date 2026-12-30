import { useEffect, useState } from "react";
import adminApi from "../../api/admin";

// Server-backed category lookup: a picker must reach every category, not just
// the first page the API returns.
export default function CategorySelect({
  value = "",
  onPick,
  status = "active",
  allLabel = "",
  selectedLabel = "",
  ariaLabel = "Category",
  placeholder = "Search categories",
  error = "",
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [categories, setCategories] = useState([]);
  const [pickedName, setPickedName] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let alive = true;
    adminApi
      .get("/admin/categories", { params: { search: query, page: 1, limit: 20, status } })
      .then(({ data }) => {
        if (alive) setCategories(data.categories || []);
      })
      .catch(() => {
        if (alive) setCategories([]);
      });
    return () => {
      alive = false;
    };
  }, [query, status]);

  const matched = categories.find((category) => category._id === value);
  const shown = value
    ? matched?.name || pickedName || selectedLabel || "Selected category"
    : allLabel || "Choose category";

  const pick = (id, name) => {
    onPick(id);
    setPickedName(name);
    setOpen(false);
    setSearch("");
    setQuery("");
  };
  const errorProps = error
    ? { "aria-invalid": "true", "aria-describedby": "category-error" }
    : {};

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          if (open) {
            setSearch("");
            setQuery("");
          }
        }}
        aria-label={shown === ariaLabel ? ariaLabel : `${ariaLabel}, ${shown}`}
        aria-expanded={open}
        {...errorProps}
        className="h-11 min-w-[160px] rounded-xl border border-slate-200 bg-white px-3 text-left text-sm text-slate-700 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
      >
        {shown}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            {...errorProps}
            className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand"
          />
          {allLabel && (
            <button
              type="button"
              onClick={() => pick("", "")}
              className="mt-1 block w-full rounded-lg px-2 py-1.5 text-left text-sm text-slate-600 hover:bg-slate-50"
            >
              {allLabel}
            </button>
          )}
          <div className="mt-1 max-h-48 overflow-y-auto">
            {categories.length === 0 ? (
              <p className="px-2 py-1.5 text-xs text-slate-400">No categories found</p>
            ) : (
              categories.map((category) => (
                <button
                  key={category._id}
                  type="button"
                  onClick={() => pick(category._id, category.name)}
                  aria-pressed={value === category._id}
                  className={`block w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${
                    value === category._id ? "font-semibold text-brand" : "text-slate-700"
                  }`}
                >
                  {category.name}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
