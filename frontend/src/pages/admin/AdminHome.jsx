import { useEffect, useMemo, useState } from "react";
import adminApi from "../../api/admin";
import { resetHomeCache } from "../../api/home";
import { assetUrl } from "../../api/axios";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";

const SECTIONS = [
  { key: "hero", title: "Hero banner", hint: "The single largest block on the home page.", max: 1 },
  { key: "deal", title: "Deal of the Day", hint: "One product with a live countdown.", max: 1 },
  { key: "featured", title: "Featured", hint: "The row under the hero.", max: 12 },
  { key: "bestseller", title: "Bestsellers", hint: "The last row before the footer.", max: 12 },
];

const emptySections = { hero: [], deal: [], featured: [], bestseller: [] };
const defaults = { featured: 4, bestseller: 4 };

const clampLimit = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(12, Math.max(1, parsed));
};

export default function AdminHome() {
  const [sections, setSections] = useState(emptySections);
  const [limits, setLimits] = useState(defaults);
  const [limitDrafts, setLimitDrafts] = useState({
    featured: String(defaults.featured),
    bestseller: String(defaults.bestseller),
  });
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState(null);

  const apply = (data) => {
    setSections({ ...emptySections, ...(data.sections || {}) });
    const nextLimits = { ...defaults, ...(data.limits || {}) };
    setLimits(nextLimits);
    setLimitDrafts({
      featured: String(nextLimits.featured),
      bestseller: String(nextLimits.bestseller),
    });
    setProducts(data.products || []);
  };

  useEffect(() => {
    let alive = true;
    adminApi
      .get("/admin/home")
      .then(({ data }) => alive && apply(data))
      .catch((err) => {
        if (!alive) return;
        setLoadError(err.response?.data?.message || "Could not load the home page");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [reload]);

  const onHome = useMemo(() => {
    const ids = new Set();
    Object.values(sections).forEach((list) => list.forEach((p) => ids.add(String(p._id))));
    return ids;
  }, [sections]);

  const candidates = products.filter((p) => !onHome.has(String(p._id)));

  const move = (key, index, delta) => {
    const list = [...sections[key]];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    setSections({ ...sections, [key]: list });
    setDirty(true);
  };

  const remove = (key, id) => {
    setSections({ ...sections, [key]: sections[key].filter((p) => String(p._id) !== String(id)) });
    setDirty(true);
  };

  const add = (key, id) => {
    const product = products.find((p) => String(p._id) === String(id));
    const max = SECTIONS.find((s) => s.key === key).max;
    if (!product || sections[key].length >= max) return;
    setSections({ ...sections, [key]: [...sections[key], product] });
    setDirty(true);
  };

  const changeLimit = (key, value) => {
    setLimitDrafts((drafts) => ({ ...drafts, [key]: value }));
    const parsed = clampLimit(value, limits[key]);
    setLimits((current) => ({ ...current, [key]: parsed }));
    if (parsed !== limits[key]) setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setNotice(null);
    const savedLimits = {
      featured: clampLimit(limitDrafts.featured, limits.featured),
      bestseller: clampLimit(limitDrafts.bestseller, limits.bestseller),
    };
    try {
      const body = {
        sections: Object.fromEntries(
          Object.entries(sections).map(([key, list]) => [key, list.map((p) => p._id)]),
        ),
        limits: savedLimits,
      };
      const { data } = await adminApi.put("/admin/home", body);
      resetHomeCache();
      apply(data);
      setDirty(false);
      setNotice({ text: "Home page saved" });
    } catch (err) {
      setNotice({ error: true, text: err.response?.data?.message || "Could not save the home page" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell title="Home page" subtitle="Choose and order what shoppers see first">
      <div className="mx-auto max-w-6xl pb-24">
        {loading ? (
          <PageLoader label="Loading the home page" />
        ) : loadError ? (
          <div role="alert" className="rounded-2xl border border-slate-200 bg-white px-4 py-16 text-center">
            <p className="text-sm text-red-600">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setLoadError("");
                setReload((n) => n + 1);
              }}
              className="mt-4 h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              {["featured", "bestseller"].map((key) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3"
                >
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">
                      {key === "featured" ? "Featured slots" : "Bestseller slots"}
                    </span>
                    <span className="block text-xs text-slate-500">
                      1 to 12. Extra picks stay saved but hidden.
                    </span>
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={limitDrafts[key]}
                    onChange={(e) => changeLimit(key, e.target.value)}
                    aria-label={`${key} slots shown`}
                    className="h-10 w-20 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {SECTIONS.map((section) => {
                const list = sections[section.key] || [];
                const full = list.length >= section.max;
                return (
                  <section
                    key={section.key}
                    className="rounded-2xl border border-slate-200 bg-white"
                  >
                    <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">{section.title}</h2>
                        <p className="mt-0.5 text-xs text-slate-500">{section.hint}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                        {section.max === 1
                          ? list.length ? "Filled" : "Empty"
                          : `${list.length} picked · ${limits[section.key]} shown`}
                      </span>
                    </header>

                    <ul className="divide-y divide-slate-100">
                      {list.length === 0 && (
                        <li className="px-4 py-6 text-center text-xs text-slate-400">
                          Nothing picked yet
                        </li>
                      )}
                      {list.map((product, index) => (
                        <li key={product._id} className="flex items-center gap-2 px-3 py-2">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-slate-100 text-[11px] font-bold text-slate-500">
                            {index + 1}
                          </span>
                          <img
                            src={assetUrl(product.images?.[0]?.url)}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-lg border border-slate-100 object-contain"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-slate-800">
                              {product.name}
                            </span>
                            <span className="block truncate text-[11px] text-slate-500">
                              {product.category?.name || "Uncategorised"}
                            </span>
                          </span>

                          {list.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() => move(section.key, index, -1)}
                                disabled={index === 0}
                                aria-label={`Move ${product.name} up`}
                                className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                onClick={() => move(section.key, index, 1)}
                                disabled={index === list.length - 1}
                                aria-label={`Move ${product.name} down`}
                                className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
                              >
                                ↓
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => remove(section.key, product._id)}
                            aria-label={`Remove ${product.name}`}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                          >
                            ✕
                          </button>
                        </li>
                      ))}
                    </ul>

                    <div className="border-t border-slate-100 px-3 py-3">
                      <label className="flex items-center gap-2">
                        <span className="sr-only">Add a product to {section.title}</span>
                        <select
                          disabled={full}
                          defaultValue=""
                          onChange={(e) => {
                            add(section.key, e.target.value);
                            e.target.value = "";
                          }}
                          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 outline-none focus:border-brand disabled:opacity-50"
                        >
                          <option value="">
                            {full ? "Section is full" : "Choose a product to add"}
                          </option>
                          {candidates.map((product) => (
                            <option key={product._id} value={product._id}>
                              {product.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}

        {notice && (
          <p
            role="status"
            className={`mt-5 rounded-lg px-3 py-2 text-sm ${
              notice.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {notice.text}
          </p>
        )}

        {!loading && !loadError && (
          <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:left-64">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
              <p className="text-xs text-slate-500">{dirty ? "Unsaved changes" : "Everything saved"}</p>
              <button
                type="button"
                onClick={save}
                disabled={saving || !dirty}
                className="h-11 rounded-lg bg-brand px-6 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save home page"}
              </button>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
