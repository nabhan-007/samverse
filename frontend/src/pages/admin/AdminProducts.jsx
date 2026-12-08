import { useEffect, useState } from "react";
import Cropper from "react-easy-crop";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { getCroppedBlob } from "../../utils/cropImage";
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

function ProductForm({ initial, categories, busy, onSave, onClose }) {
  const [form, setForm] = useState({
    name: initial.name || "",
    slug: initial.slug || "",
    brand: initial.brand || "",
    description: initial.description || "",
    mrp: initial.mrp ?? "",
    price: initial.price ?? "",
    stock: initial.stock ?? "",
    highlights: (initial.highlights || []).join("\n"),
    category: initial.category || categories[0]?._id || "",
    homePlacement: initial.homePlacement || "none",
    codEligible: initial.codEligible !== false,
    dealEndsAt: initial.dealEndsAt ? new Date(new Date(initial.dealEndsAt).getTime() - new Date(initial.dealEndsAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
  });
  const [specsForm, setSpecsForm] = useState(() => {
    const s = initial.specs || {};
    const boolText = (v) => (v === true ? "true" : v === false ? "false" : "");
    return {
      displaySize: s.displaySize ?? "",
      displayType: s.displayType || "",
      refreshRate: s.refreshRate ?? "",
      resolution: s.resolution || "",
      chipset: s.chipset || "",
      ramGB: (s.ramGB || []).join(", "),
      storageGB: (s.storageGB || []).join(", "),
      os: s.os || "",
      cameraMP: (s.cameraMP || []).join(", "),
      batteryMah: s.batteryMah ?? "",
      network5g: s.network5g === true,
      network4g: s.network4g === true,
      wifi: s.wifi || "",
      bluetooth: s.bluetooth || "",
      nfc: boolText(s.nfc),
      dualSim: boolText(s.dualSim),
      fingerprint: boolText(s.fingerprint),
      weightGrams: s.weightGrams ?? "",
      waterResistance: s.waterResistance || "",
      specialFeatures: (s.specialFeatures || []).join("\n"),
    };
  });
  const [slots, setSlots] = useState(() =>
    (initial.images || []).map((image) => ({ ...image, kind: "kept" })),
  );
  const [queue, setQueue] = useState([]);
  const [dragIndex, setDragIndex] = useState(null);
  const [hoverIndex, setHoverIndex] = useState(null);

  const moveSlotTo = (from, to) => {
    if (from === null || from === to) return;
    setSlots((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [cropping, setCropping] = useState(false);
  const [error, setError] = useState("");

  const set = (key) => (event) => {
    setForm((f) => ({ ...f, [key]: event.target.value }));
    setError("");
  };

  const setSpec = (key) => (event) => {
    setSpecsForm((f) => ({ ...f, [key]: event.target.value }));
    setError("");
  };

  const listOf = (value) =>
    String(value || "")
      .split(/[\n,]+/)
      .map((n) => Number(String(n).trim()))
      .filter((n) => Number.isFinite(n) && n > 0);

  const addFiles = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (slots.length + queue.length + files.length > 10) {
      setError("At most 10 images per product");
      return;
    }
    setQueue((q) => [...q, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };

  const advance = () => {
    URL.revokeObjectURL(queue[0].url);
    setQueue((q) => q.slice(1));
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
  };

  const applyCrop = async () => {
    if (!area || !queue[0]) return;
    setCropping(true);
    try {
      const blob = await getCroppedBlob(queue[0].url, area);
      const file = new File([blob], `product-${Date.now()}.jpg`, { type: "image/jpeg" });
      setSlots((s) => [...s, { file, url: URL.createObjectURL(file), kind: "fresh" }]);
      advance();
    } catch {
      setError("Could not crop that image");
    } finally {
      setCropping(false);
    }
  };

  const move = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= slots.length) return;
    setSlots((list) => {
      const next = [...list];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeSlot = (index) => {
    const slot = slots[index];
    if (slot.kind === "fresh") URL.revokeObjectURL(slot.url);
    setSlots((list) => list.filter((_, i) => i !== index));
  };

  const close = () => {
    queue.forEach((item) => URL.revokeObjectURL(item.url));
    slots.filter((s) => s.kind === "fresh").forEach((s) => URL.revokeObjectURL(s.url));
    onClose();
  };

  const submit = (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2) return setError("Name must be at least 2 characters");
    if (slots.length < 3) return setError("Add at least 3 images");
    if (!form.category) return setError("Choose a category");

    const data = new FormData();
    ["name", "slug", "brand", "description", "mrp", "price", "stock", "highlights", "category", "homePlacement", "codEligible", "dealEndsAt"].forEach((key) =>
      data.append(key, form[key]),
    );
    data.append(
      "images",
      JSON.stringify(
        slots.filter((s) => s.kind === "kept").map((s) => ({ url: s.url, publicId: s.publicId })),
      ),
    );
    const specs = {
      displaySize: specsForm.displaySize,
      refreshRate: specsForm.refreshRate,
      batteryMah: specsForm.batteryMah,
      weightGrams: specsForm.weightGrams,
      displayType: specsForm.displayType,
      resolution: specsForm.resolution,
      chipset: specsForm.chipset,
      os: specsForm.os,
      wifi: specsForm.wifi,
      bluetooth: specsForm.bluetooth,
      waterResistance: specsForm.waterResistance,
      ramGB: listOf(specsForm.ramGB),
      storageGB: listOf(specsForm.storageGB),
      cameraMP: listOf(specsForm.cameraMP),
      network5g: specsForm.network5g,
      network4g: specsForm.network4g,
      specialFeatures: specsForm.specialFeatures.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean),
    };
    if (specsForm.nfc) specs.nfc = specsForm.nfc === "true";
    if (specsForm.dualSim) specs.dualSim = specsForm.dualSim === "true";
    if (specsForm.fingerprint) specs.fingerprint = specsForm.fingerprint === "true";
    data.append("specs", JSON.stringify(specs));
    slots.filter((s) => s.kind === "fresh").forEach((s) => data.append("images", s.file, s.file.name));
    onSave(data);
  };

  const input = "mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";
  const specHead = "mt-4 text-xs font-bold uppercase tracking-wide text-slate-500";
  const specLabel = "text-sm font-medium text-slate-700";

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
      <form onSubmit={submit} className="mx-auto w-full max-w-[640px] rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-bold text-slate-900">{initial._id ? "Edit product" : "New product"}</h2>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Name<input autoFocus value={form.name} onChange={set("name")} className={input} /></label>
          <label className="text-sm font-medium text-slate-700">Slug <span className="font-normal text-slate-400">(optional)</span><input value={form.slug} onChange={set("slug")} className={input} /></label>
          <label className="text-sm font-medium text-slate-700">Category<select value={form.category} onChange={set("category")} className={input}>
            {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select></label>
          <label className="text-sm font-medium text-slate-700">MRP<input type="number" min="0" value={form.mrp} onChange={set("mrp")} className={input} /></label>
          <label className="text-sm font-medium text-slate-700">Selling price<input type="number" min="0" value={form.price} onChange={set("price")} className={input} /></label>
          <label className="text-sm font-medium text-slate-700">Stock<input type="number" min="0" value={form.stock} onChange={set("stock")} className={input} /></label>
          <label className="text-sm font-medium text-slate-700">Highlights <span className="font-normal text-slate-400">(one per line)</span><textarea value={form.highlights} onChange={set("highlights")} rows={3} placeholder={"Galaxy AI\nAMOLED display"} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand" /></label>
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">Home page placement <span className="font-normal text-slate-400">(controls which section shows this product)</span><select value={form.homePlacement} onChange={set("homePlacement")} className={input}>
            <option value="none">Not on home page</option>
            <option value="hero">Hero banner</option>
            <option value="featured">Featured products</option>
            <option value="bestseller">Best sellers</option>
            <option value="deal">Deal of the Day</option>
          </select></label>
          {form.homePlacement === "deal" && (
            <>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Deal ends at <span className="font-normal text-slate-400">(leave empty for no expiry)</span><input type="datetime-local" value={form.dealEndsAt || ""} onChange={set("dealEndsAt")} className={input} /></label>
              <p className="text-xs text-amber-700 sm:col-span-2">Only the deal ending soonest shows on the home page. If more than one product is a deal, the others still rank first in Featured sorting.</p>
            </>
          )}
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2">
            <input type="checkbox" checked={!!form.codEligible} onChange={(e) => setForm((f) => ({ ...f, codEligible: e.target.checked }))} className="h-4 w-4 accent-brand" />
            Cash on delivery eligible
          </label>
        </div>
        <label className="mt-4 block text-sm font-medium text-slate-700">Description<textarea value={form.description} onChange={set("description")} rows={3} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand" /></label>

        <div className="mt-6 rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-bold text-slate-900">Specifications</h3>
          <p className="mt-0.5 text-xs text-slate-400">Optional. Blank fields stay hidden on the product page.</p>

          <p className={specHead}>Display</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Display size (inches)<input type="number" step="0.1" min="0" value={specsForm.displaySize} onChange={setSpec("displaySize")} className={input} /></label>
            <label className={specLabel}>Display type<input value={specsForm.displayType} onChange={setSpec("displayType")} placeholder="Dynamic AMOLED 2X" className={input} /></label>
            <label className={specLabel}>Refresh rate (Hz)<input type="number" min="0" value={specsForm.refreshRate} onChange={setSpec("refreshRate")} placeholder="120" className={input} /></label>
            <label className={specLabel}>Resolution<input value={specsForm.resolution} onChange={setSpec("resolution")} placeholder="QHD+" className={input} /></label>
          </div>

          <p className={specHead}>Performance</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Chipset<input value={specsForm.chipset} onChange={setSpec("chipset")} className={input} /></label>
            <label className={specLabel}>Operating system<input value={specsForm.os} onChange={setSpec("os")} placeholder="Android 15" className={input} /></label>
            <label className={specLabel}>RAM (GB, comma separated)<input value={specsForm.ramGB} onChange={setSpec("ramGB")} placeholder="12" className={input} /></label>
            <label className={specLabel}>Storage (GB, comma separated)<input value={specsForm.storageGB} onChange={setSpec("storageGB")} placeholder="256, 512" className={input} /></label>
          </div>

          <p className={specHead}>Camera</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={`${specLabel} sm:col-span-2`}>Camera (MP, comma separated)<input value={specsForm.cameraMP} onChange={setSpec("cameraMP")} placeholder="200, 50, 12" className={input} /></label>
          </div>

          <p className={specHead}>Battery</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Battery (mAh)<input type="number" min="0" value={specsForm.batteryMah} onChange={setSpec("batteryMah")} placeholder="5000" className={input} /></label>
          </div>

          <p className={specHead}>Connectivity</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={specsForm.network5g} onChange={(e) => setSpecsForm((f) => ({ ...f, network5g: e.target.checked }))} className="h-4 w-4 accent-brand" /> 5G
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={specsForm.network4g} onChange={(e) => setSpecsForm((f) => ({ ...f, network4g: e.target.checked }))} className="h-4 w-4 accent-brand" /> 4G
            </label>
            <label className={specLabel}>Wi-Fi<input value={specsForm.wifi} onChange={setSpec("wifi")} placeholder="Wi-Fi 7" className={input} /></label>
            <label className={specLabel}>Bluetooth<input value={specsForm.bluetooth} onChange={setSpec("bluetooth")} placeholder="5.3" className={input} /></label>
            <label className={specLabel}>NFC<select value={specsForm.nfc} onChange={setSpec("nfc")} className={input}>
              <option value="">Not sure</option><option value="true">Yes</option><option value="false">No</option>
            </select></label>
            <label className={specLabel}>Dual SIM<select value={specsForm.dualSim} onChange={setSpec("dualSim")} className={input}>
              <option value="">Not sure</option><option value="true">Yes</option><option value="false">No</option>
            </select></label>
            <label className={specLabel}>Fingerprint<select value={specsForm.fingerprint} onChange={setSpec("fingerprint")} className={input}>
              <option value="">Not sure</option><option value="true">Yes</option><option value="false">No</option>
            </select></label>
          </div>

          <p className={specHead}>Body</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Weight (g)<input type="number" min="0" value={specsForm.weightGrams} onChange={setSpec("weightGrams")} className={input} /></label>
            <label className={specLabel}>Water resistance<input value={specsForm.waterResistance} onChange={setSpec("waterResistance")} placeholder="IP68" className={input} /></label>
            <label className={`${specLabel} sm:col-span-2`}>Special features (one per line)<textarea value={specsForm.specialFeatures} onChange={setSpec("specialFeatures")} rows={3} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand" /></label>
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-700">Images ({slots.length}/10)</p>
            <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              Add images
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addFiles} className="hidden" />
            </label>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
            {slots.map((slot, index) => (
              <div
                key={slot.publicId || slot.url}
                draggable
                onDragStart={(e) => {
                  setDragIndex(index);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverIndex(index);
                }}
                onDragLeave={() => setHoverIndex(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  moveSlotTo(dragIndex, index);
                  setDragIndex(null);
                  setHoverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setHoverIndex(null);
                }}
                className={`relative cursor-grab overflow-hidden rounded-lg border border-slate-200 active:cursor-grabbing ${hoverIndex === index && dragIndex !== index ? "ring-2 ring-brand" : ""} ${dragIndex === index ? "opacity-50" : ""}`}
              >
                <img src={slot.url} alt={`Image ${index + 1}`} className="h-20 w-full bg-white object-contain p-1" />
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[10px] text-white">{index === 0 ? "1 · Primary" : index + 1}</span>
                <div className="flex justify-between bg-slate-50 p-1">
                  <button type="button" onClick={() => move(index, -1)} aria-label="Move left" className="px-1 text-slate-500">←</button>
                  <button type="button" onClick={() => removeSlot(index)} aria-label="Remove image" className="text-xs text-red-600">Remove</button>
                  <button type="button" onClick={() => move(index, 1)} aria-label="Move right" className="px-1 text-slate-500">→</button>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">Minimum 3 images. Drag tiles to reorder. The first image is the primary. Crop and resize happen in your browser.</p>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-6 flex gap-3">
          <button type="submit" disabled={busy} className="h-11 flex-1 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
            {busy ? "Saving..." : "Save product"}
          </button>
          <button type="button" onClick={close} className="h-11 rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-600 hover:bg-slate-50">Cancel</button>
        </div>
      </form>

      {queue[0] && (
        <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-slate-900/80 p-4">
          <div className="relative h-[65vh] w-full max-w-2xl">
            <Cropper
              key={queue[0].url}
              image={queue[0].url}
              crop={crop}
              zoom={zoom}
              aspect={1}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => setArea(pixels)}
            />
          </div>
          <input type="range" min="1" max="3" step="0.1" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-64" aria-label="Zoom" />
          <div className="flex gap-3">
            <button type="button" onClick={applyCrop} disabled={cropping || !area} className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50">
              {cropping ? "Cropping..." : "Apply crop"}
            </button>
            <button type="button" onClick={advance} className="h-10 rounded-lg bg-white/20 px-5 text-sm font-medium text-white">Skip</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminProducts() {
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
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null);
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
        if (alive) setCategories(data.categories);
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

  const save = async (data) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (editing._id) {
        await adminApi.patch(`/admin/products/${editing._id}`, data);
        setNotice("Product updated");
      } else {
        await adminApi.post("/admin/products", data);
        setNotice("Product created");
        setPage(1);
      }
      setEditing(null);
      reload();
    } catch (err) {
      const errors = err.response?.data?.errors;
      setError(errors ? Object.values(errors).join(" ") : err.response?.data?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  };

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
              <button onClick={() => setEditing({})} className="h-9 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">Add product</button>
            )}
            {pager}
          </div>
        </div>

        {loading ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500">Loading products...</p>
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
                    <td className="px-4 py-3 text-slate-600">{rupees(product.price)} <span className="text-xs text-slate-400 line-through">{rupees(product.mrp)}</span></td>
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
                            <button onClick={() => setEditing(product)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-brand">Edit</button>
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
                    <button onClick={() => setEditing(product)} className="px-2 text-xs font-semibold text-brand">Edit</button>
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

      {editing && (
        <ProductForm initial={editing} categories={categories} busy={busy} onSave={save} onClose={() => setEditing(null)} />
      )}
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
