import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import Cropper from "react-easy-crop";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import PageLoader from "../../components/PageLoader";
import CategorySelect from "../../components/admin/CategorySelect";
import { getCroppedBlob } from "../../utils/cropImage";
import { colourSwatch } from "../../utils/variant";

const NAME_PATTERN = /^[\p{L}\p{N} .,&+()-]+$/u;

const positiveNumber = (label, integer = false) => ({
  validate: (value) => {
    if (value === "" || value === undefined || value === null) return true;
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return `${label} must be greater than 0`;
    if (integer && !Number.isInteger(number)) return `${label} must be a whole number`;
    return true;
  },
});

const positiveList = (label, integer = false) => ({
  validate: (value) => {
    if (!String(value || "").trim()) return true;
    const items = String(value).split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
    const valid = items.every((item) => {
      const number = Number(item);
      return Number.isFinite(number) && number > 0 && (!integer || Number.isInteger(number));
    });
    return valid || `${label} must be ${integer ? "whole numbers" : "numbers"} greater than 0`;
  },
});

const NAME_RULE = {
  required: "Enter a product name",
  minLength: { value: 2, message: "Name must be at least 2 characters" },
  maxLength: { value: 80, message: "Name must be at most 80 characters" },
  pattern: { value: NAME_PATTERN, message: "Use letters, numbers, spaces and . , & + ( ) - only" },
};

const SLUG_RULE = {
  validate: (value) =>
    !value || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) || "Use lowercase letters, numbers and hyphens",
};

const MRP_RULE = {
  required: "Enter a valid MRP",
  validate: (value) => Number(value) > 0 || "Enter a valid MRP",
};

const PRICE_RULE = {
  required: "Enter a valid selling price",
  validate: (value, values) => {
    const price = Number(value);
    if (!Number.isFinite(price) || price <= 0) return "Enter a valid selling price";
    const mrp = Number(values.mrp);
    if (Number.isFinite(mrp) && price > mrp) return "Selling price cannot be greater than MRP";
    return true;
  },
};

const STOCK_RULE = {
  required: "Enter stock",
  validate: (value) =>
    (Number.isInteger(Number(value)) && Number(value) >= 0) || "Stock must be a whole number, 0 or more",
};

function ProductEditor({ initial, busy, onSave, onRetryOptions, onCancel }) {
  const s = initial.specs || {};
  const boolText = (value) => (value === true ? "true" : value === false ? "false" : "");
  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError: setFieldError,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: initial.name || "",
      slug: initial.slug || "",
      brand: initial.brand || "",
      description: initial.description || "",
      mrp: initial.mrp ?? "",
      price: initial.price ?? "",
      stock: initial.stock ?? "",
      highlights: (initial.highlights || []).join("\n"),
      category: initial.category || "",
      homePlacement: initial.homePlacement || "none",
      codEligible: initial.codEligible !== false,
      dealEndsAt: initial.dealEndsAt ? new Date(new Date(initial.dealEndsAt).getTime() - new Date(initial.dealEndsAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
      discountType: initial.discount?.type || "none",
      discountValue: initial.discount?.value ?? "",
      discountStartsAt: initial.discount?.startsAt ? new Date(new Date(initial.discount.startsAt).getTime() - new Date(initial.discount.startsAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
      discountEndsAt: initial.discount?.endsAt ? new Date(new Date(initial.discount.endsAt).getTime() - new Date(initial.discount.endsAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
      specs: {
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
      },
    },
  });
  const homePlacement = useWatch({ control, name: "homePlacement" });
  const discountType = useWatch({ control, name: "discountType" });
  const category = useWatch({ control, name: "category" });
  const fieldError = (path, id) => {
    const found = path.split(".").reduce((value, key) => value?.[key], errors);
    return found ? <p id={id} role="alert" className="mt-1 text-xs text-red-600">{found.message}</p> : null;
  };
  const [slots, setSlots] = useState(() =>
    (initial.images || []).map((image) => ({ ...image, kind: "kept" })),
  );
  const [variantRows, setVariantRows] = useState(() => {
    const rows = (initial.variants || []).map((variant) => ({
      _id: variant._id,
      storage: variant.attributes?.storage || "",
      colour: variant.attributes?.colour || "",
      colourHex: variant.attributes?.colourHex || "",
      mrp: variant.mrp,
      price: variant.price,
      stock: variant.stock,
      images: (variant.images || []).map((image) => ({ ...image, persisted: true })),
      queued: [],
    }));
    return rows.length
      ? rows
      : [{ storage: "", colour: "", colourHex: "", mrp: initial.mrp ?? "", price: initial.price ?? "", stock: initial.stock ?? "", images: [], queued: [] }];
  });
  const setVariant = (index, key, value) =>
    setVariantRows((rows) => rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  const addVariant = () =>
    setVariantRows((rows) => [
      ...rows,
      { storage: "", colour: "", colourHex: "", mrp: rows[0]?.mrp ?? "", price: rows[0]?.price ?? "", stock: 0, images: [], queued: [] },
    ]);
  const removeVariant = (index) =>
    setVariantRows((rows) => (rows.length === 1 ? rows : rows.filter((_, i) => i !== index)));

  const productImageIds = new Set((initial.images || []).map((image) => image.publicId));

  // With more than one option the server mirrors the cheapest option's price
  // and MRP and the total stock onto the product, so the base fields follow
  // the option rows instead of being separately editable.
  const multiOption = variantRows.length > 1;
  const pricedRows = variantRows.filter(
    (row) => String(row.mrp).trim() !== "" && String(row.price).trim() !== "",
  );
  const cheapestRow = pricedRows
    .map((row) => ({ mrp: Number(row.mrp), price: Number(row.price) }))
    .filter((row) => Number.isFinite(row.mrp) && row.mrp > 0 && Number.isFinite(row.price) && row.price > 0)
    .sort((a, b) => a.price - b.price)[0];
  const derived = {
    mrp: cheapestRow?.mrp || "",
    price: cheapestRow?.price || "",
    stock: pricedRows.reduce((sum, row) => {
      const n = Number(row.stock);
      return sum + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
    }, 0),
  };

  const patchRow = (index, change) =>
    setVariantRows((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const mergeVariantImages = (list) =>
    setVariantRows((rows) =>
      rows.map((row) => {
        const match = (list || []).find((variant) => String(variant._id) === String(row._id));
        return match
          ? { ...row, images: (match.images || []).map((image) => ({ ...image, persisted: true })) }
          : row;
      }),
    );

  const toggleRowImage = (index, image) =>
    setVariantRows((rows) =>
      rows.map((row, i) => {
        if (i !== index) return row;
        const on = (row.images || []).some((item) => item.publicId === image.publicId);
        return {
          ...row,
          images: on
            ? row.images.filter((item) => item.publicId !== image.publicId)
            : [...row.images, { url: image.url, publicId: image.publicId }],
        };
      }),
    );

  // Saved rows upload and remove images through their own API calls, so those
  // changes apply immediately; cancelling the form does not undo them. New-row
  // files stay queued until the save creates the option.
  const removeRowImage = async (index, image) => {
    const row = variantRows[index];
    if (!row._id || !image.persisted) {
      patchRow(index, { images: row.images.filter((item) => item.publicId !== image.publicId) });
      return;
    }
    setError("");
    try {
      const { data } = await adminApi.delete(
        `/admin/products/${initial._id}/variants/${row._id}/images`,
        { data: { publicId: image.publicId } },
      );
      mergeVariantImages(data.variants);
    } catch (err) {
      setError(err.response?.data?.message || "Could not remove that image");
    }
  };

  const removeQueuedImage = (index, qIndex) =>
    setVariantRows((rows) =>
      rows.map((row, i) => {
        if (i !== index) return row;
        URL.revokeObjectURL(row.queued[qIndex].url);
        return { ...row, queued: row.queued.filter((_, j) => j !== qIndex) };
      }),
    );

  const addRowFiles = async (index, event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;
    setError("");
    const row = variantRows[index];
    if (files.length > 3) return setError("Add at most 3 images at a time");
    if ((row.images?.length || 0) + (row.queued?.length || 0) + files.length > 10)
      return setError("An option can have at most 10 images");
    const big = files.find((file) => file.size > 2 * 1024 * 1024);
    if (big) return setError(`${big.name} is larger than 2MB`);

    if (!row._id) {
      patchRow(index, {
        queued: [...row.queued, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))],
      });
      return;
    }
    const data = new FormData();
    files.forEach((file) => data.append("images", file, file.name));
    try {
      const response = await adminApi.post(
        `/admin/products/${initial._id}/variants/${row._id}/images`,
        data,
      );
      mergeVariantImages(response.data.variants);
    } catch (err) {
      setError(err.response?.data?.message || "Could not upload those images");
    }
  };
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
  const [resumable, setResumable] = useState(false);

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
      const file = new File([blob], "product.jpg", { type: "image/jpeg" });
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
    variantRows.forEach((row) => (row.queued || []).forEach((item) => URL.revokeObjectURL(item.url)));
    onCancel();
  };

  const submit = handleSubmit(async (values) => {
    setError("");
    setResumable(false);
    if (slots.length < 3) return setError("Add at least 3 images");
    if (slots.length > 10) return setError("At most 10 images per product");
    if (
      variantRows.some(
        (row) =>
          String(row.mrp).trim() !== "" &&
          String(row.price).trim() !== "" &&
          String(row.stock).trim() === "",
      )
    ) {
      return setError("Enter stock for every option");
    }
    if (variantRows.some((row) => (row.images?.length || 0) > 0 && row.images.length < 3)) {
      return setError("An option needs at least 3 images");
    }

    const data = new FormData();
    const override = multiOption
      ? { mrp: derived.mrp, price: derived.price, stock: derived.stock }
      : {};
    ["name", "slug", "brand", "description", "mrp", "price", "stock", "highlights", "category", "homePlacement", "codEligible", "dealEndsAt", "discountType", "discountValue", "discountStartsAt", "discountEndsAt"].forEach((key) => {
      const value = key in override ? override[key] : values[key];
      data.append(key, value ?? "");
    });
    data.append(
      "images",
      JSON.stringify(
        slots.filter((slot) => slot.kind === "kept").map((slot) => ({ url: slot.url, publicId: slot.publicId })),
      ),
    );
    const specs = {
      displaySize: values.specs.displaySize,
      refreshRate: values.specs.refreshRate,
      batteryMah: values.specs.batteryMah,
      weightGrams: values.specs.weightGrams,
      displayType: values.specs.displayType,
      resolution: values.specs.resolution,
      chipset: values.specs.chipset,
      os: values.specs.os,
      wifi: values.specs.wifi,
      bluetooth: values.specs.bluetooth,
      waterResistance: values.specs.waterResistance,
      ramGB: listOf(values.specs.ramGB),
      storageGB: listOf(values.specs.storageGB),
      cameraMP: listOf(values.specs.cameraMP),
      network5g: values.specs.network5g,
      network4g: values.specs.network4g,
      specialFeatures: String(values.specs.specialFeatures || "").split(/[\n,]+/).map((item) => item.trim()).filter(Boolean),
    };
    if (values.specs.nfc) specs.nfc = values.specs.nfc === "true";
    if (values.specs.dualSim) specs.dualSim = values.specs.dualSim === "true";
    if (values.specs.fingerprint) specs.fingerprint = values.specs.fingerprint === "true";
    data.append("specs", JSON.stringify(specs));
    slots.filter((slot) => slot.kind === "fresh").forEach((slot) => data.append("images", slot.file, slot.file.name));

    const result = await onSave(data, variantRows);
    if (result && !result.ok) {
      Object.entries(result.errors || {}).forEach(([field, message]) => {
        if (field === "specs") setError(message);
        else setFieldError(field, { message });
      });
      if (result.message) setError(result.message);
      setResumable(Boolean(result.resumable));
    }
  });

  const retryOptions = async () => {
    if (!onRetryOptions) return;
    setError("");
    const result = await onRetryOptions();
    if (result && !result.ok) {
      setError(result.message || "Could not save options");
      setResumable(Boolean(result.resumable));
    }
  };

  const input = "mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";
  const specHead = "mt-4 text-xs font-bold uppercase tracking-wide text-slate-500";
  const specLabel = "text-sm font-medium text-slate-700";

  return (
    <div>
      <form onSubmit={submit} noValidate className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Name<input autoFocus {...register("name", NAME_RULE)} aria-invalid={!!errors.name} className={input} />{fieldError("name")}</label>
          <label className="text-sm font-medium text-slate-700">Slug <span className="font-normal text-slate-400">(optional)</span><input {...register("slug", SLUG_RULE)} aria-invalid={!!errors.slug} className={input} />{fieldError("slug")}</label>
          <div className="text-sm font-medium text-slate-700">
            <p>Category</p>
            <input type="hidden" {...register("category", { required: "Choose a category" })} />
            <CategorySelect
              value={category}
              onPick={(id) => setValue("category", id, { shouldValidate: true })}
              selectedLabel={initial.categoryName || ""}
              ariaLabel="Choose category"
              error={errors.category?.message}
            />
            {fieldError("category", "category-error")}
          </div>
          {multiOption ? (
            <>
              <label className="text-sm font-medium text-slate-700">MRP <span className="font-normal text-slate-400">(from options)</span><input disabled value={derived.mrp} inputMode="decimal" className={`${input} bg-slate-50 text-slate-500`} /></label>
              <label className="text-sm font-medium text-slate-700">Selling price <span className="font-normal text-slate-400">(from options)</span><input disabled value={derived.price} inputMode="decimal" className={`${input} bg-slate-50 text-slate-500`} /></label>
              <label className="text-sm font-medium text-slate-700">Stock <span className="font-normal text-slate-400">(from options)</span><input disabled value={derived.stock} inputMode="numeric" className={`${input} bg-slate-50 text-slate-500`} /></label>
            </>
          ) : (
            <>
              <label className="text-sm font-medium text-slate-700">MRP<input type="number" inputMode="decimal" {...register("mrp", MRP_RULE)} aria-invalid={!!errors.mrp} className={input} />{fieldError("mrp")}</label>
              <label className="text-sm font-medium text-slate-700">Selling price<input type="number" inputMode="decimal" {...register("price", PRICE_RULE)} aria-invalid={!!errors.price} className={input} />{fieldError("price")}</label>
              <label className="text-sm font-medium text-slate-700">Stock<input type="number" inputMode="numeric" {...register("stock", STOCK_RULE)} aria-invalid={!!errors.stock} className={input} />{fieldError("stock")}</label>
            </>
          )}

          <div className="sm:col-span-2">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-medium text-slate-700">Options</p>
              <button type="button" onClick={addVariant} disabled={resumable} className="text-xs font-semibold text-brand hover:underline disabled:opacity-50">+ Add option</button>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Each row can be a storage and colour combination (e.g. 256GB · Titanium Gray). Leave one row for a single-option product. Colour variants show as swatches on the product page. With more than one row, the base MRP, selling price and stock are not editable: they follow the cheapest option&apos;s price and MRP and the total stock.
            </p>
            <div className="mt-2 space-y-2">
              {variantRows.map((row, index) => {
                const preview = colourSwatch({ attributes: { colourHex: row.colourHex } });
                return (
                <fieldset key={row._id || index} className="rounded-xl border border-slate-200 p-2.5">
                  <legend className="px-1 text-xs font-semibold text-slate-600">Option {index + 1}</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <label className="text-xs text-slate-500">Storage<input disabled={resumable} aria-label={`Option ${index + 1} Storage`} value={row.storage} onChange={(e) => setVariant(index, "storage", e.target.value)} placeholder="256GB" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand disabled:opacity-60" /></label>
                    <div className="text-xs text-slate-500">
                      <label className="block">
                        <span className="flex items-center gap-1.5">
                          Colour
                          {preview && (
                            <span
                              aria-hidden="true"
                              className="inline-block h-3 w-3 rounded-full border border-slate-300"
                              style={{ backgroundColor: preview }}
                            />
                          )}
                        </span>
                        <input disabled={resumable} aria-label={`Option ${index + 1} Colour`} value={row.colour} onChange={(e) => setVariant(index, "colour", e.target.value)} placeholder="Titanium" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand disabled:opacity-60" />
                      </label>
                      <div className="mt-1 flex gap-1">
                        <input disabled={resumable} type="color" aria-label={`Option ${index + 1} Colour swatch`} value={row.colourHex || "#000000"} onChange={(e) => setVariant(index, "colourHex", e.target.value)} className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5 disabled:opacity-60" />
                        <input disabled={resumable} value={row.colourHex} onChange={(e) => setVariant(index, "colourHex", e.target.value)} placeholder="#1a2b3c" maxLength={7} aria-label={`Option ${index + 1} Colour hex`} className="h-10 w-full min-w-0 rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand disabled:opacity-60" />
                      </div>
                    </div>
                    <label className="text-xs text-slate-500">MRP<input disabled={resumable} type="number" inputMode="decimal" aria-label={`Option ${index + 1} MRP`} value={row.mrp} onChange={(e) => setVariant(index, "mrp", e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand disabled:opacity-60" /></label>
                    <label className="text-xs text-slate-500">Price<input disabled={resumable} type="number" inputMode="decimal" aria-label={`Option ${index + 1} Price`} value={row.price} onChange={(e) => setVariant(index, "price", e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand disabled:opacity-60" /></label>
                    <label className="text-xs text-slate-500">Stock<input disabled={resumable} type="number" inputMode="numeric" aria-label={`Option ${index + 1} Stock`} value={row.stock} onChange={(e) => setVariant(index, "stock", e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-brand disabled:opacity-60" /></label>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {(row.images || []).filter((image) => !productImageIds.has(image.publicId)).map((image) => (
                      <div key={image.publicId} className="relative">
                        <img src={image.url} alt="" className="h-12 w-12 rounded-lg border border-slate-200 bg-white object-contain p-0.5" />
                        <button type="button" disabled={resumable} onClick={() => removeRowImage(index, image)} aria-label="Remove option image" className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-slate-900 text-[11px] font-bold leading-none text-white disabled:opacity-50">×</button>
                      </div>
                    ))}
                    {(row.queued || []).map((item, qIndex) => (
                      <div key={item.url} className="relative">
                        <img src={item.url} alt="" className="h-12 w-12 rounded-lg border border-dashed border-brand/60 bg-white object-contain p-0.5" />
                        <button type="button" disabled={resumable} onClick={() => removeQueuedImage(index, qIndex)} aria-label="Remove queued option image" className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-slate-900 text-[11px] font-bold leading-none text-white disabled:opacity-50">×</button>
                      </div>
                    ))}
                    <label className="cursor-pointer rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
                      Add images
                      <input disabled={resumable} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => addRowFiles(index, e)} className="hidden" />
                    </label>
                    <span className="text-[11px] text-slate-400">{(row.images?.length || 0) + (row.queued?.length || 0)}/10</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">An option needs 3–10 images, or leave empty to use the product images.</p>
                  {productImageIds.size > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Product images:</span>
                      {(initial.images || []).map((image) => {
                        const on = (row.images || []).some((item) => item.publicId === image.publicId);
                        return (
                          <button
                            key={image.publicId}
                            type="button"
                            disabled={resumable}
                            aria-pressed={on}
                            aria-label={`Use product image ${image.publicId}`}
                            onClick={() => toggleRowImage(index, image)}
                            className={`h-9 w-9 overflow-hidden rounded border-2 bg-white p-0.5 ${on ? "border-brand" : "border-slate-200 opacity-60 hover:opacity-100"}`}
                          >
                            <img src={image.url} alt="" className="h-full w-full object-contain" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {variantRows.length > 1 && (
                    <button type="button" disabled={resumable} onClick={() => removeVariant(index)} className="mt-2 inline-flex min-h-6 items-center px-1 text-xs font-semibold text-red-600 disabled:opacity-50">Remove this option</button>
                  )}
                </fieldset>
                );
              })}
            </div>
          </div>

          <label className="text-sm font-medium text-slate-700">Highlights <span className="font-normal text-slate-400">(one per line)</span><textarea {...register("highlights")} rows={3} placeholder={"Galaxy AI\nAMOLED display"} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand" /></label>

          <div className="sm:col-span-2">
            <p className="text-sm font-medium text-slate-700">Sale discount</p>
            <p className="mt-0.5 text-xs text-slate-400">
              Lowers the price before coupons. Leave it off for no sale. Percent must be 100 or less; a flat amount never takes the price below ₹1.
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-slate-500">Type
                <select {...register("discountType")} className={input}>
                  <option value="none">No discount</option>
                  <option value="percent">Percent off</option>
                  <option value="flat">Flat amount off</option>
                </select>
              </label>
              {discountType !== "none" && (
                <>
                  <label className="text-xs text-slate-500">Value {discountType === "percent" ? "(%)" : "(₹)"}
                    <input type="number" inputMode="decimal" {...register("discountValue")} className={input} />
                  </label>
                  <label className="text-xs text-slate-500">Starts <span className="text-slate-400">(optional)</span>
                    <input type="datetime-local" {...register("discountStartsAt")} className={input} />
                  </label>
                  <label className="text-xs text-slate-500">Ends <span className="text-slate-400">(optional)</span>
                    <input type="datetime-local" {...register("discountEndsAt")} className={input} />
                  </label>
                </>
              )}
            </div>
          </div>
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">Home page placement <span className="font-normal text-slate-400">(controls which section shows this product)</span><select {...register("homePlacement")} className={input}>
            <option value="none">Not on home page</option>
            <option value="hero">Hero banner</option>
            <option value="featured">Featured products</option>
            <option value="bestseller">Best sellers</option>
            <option value="deal">Deal of the Day</option>
          </select></label>
          {homePlacement === "deal" && (
            <>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Deal ends at <span className="font-normal text-slate-400">(leave empty for no expiry)</span><input type="datetime-local" {...register("dealEndsAt")} className={input} /></label>
              <p className="text-xs text-amber-700 sm:col-span-2">Only the deal ending soonest shows on the home page. If more than one product is a deal, the others still rank first in Featured sorting.</p>
            </>
          )}
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2">
            <input type="checkbox" {...register("codEligible")} className="h-4 w-4 accent-brand" />
            Cash on delivery eligible
          </label>
        </div>
        <label className="mt-4 block text-sm font-medium text-slate-700">Description<textarea {...register("description")} rows={3} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand" /></label>

        <div className="mt-6 rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-bold text-slate-900">Specifications</h3>
          <p className="mt-0.5 text-xs text-slate-400">Optional. Blank fields stay hidden on the product page.</p>

          <p className={specHead}>Display</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Display size (inches)<input type="number" step="0.1" inputMode="decimal" {...register("specs.displaySize", positiveNumber("Display size"))} aria-invalid={!!errors.specs?.displaySize} className={input} />{fieldError("specs.displaySize")}</label>
            <label className={specLabel}>Display type<input {...register("specs.displayType")} placeholder="Dynamic AMOLED 2X" className={input} /></label>
            <label className={specLabel}>Refresh rate (Hz)<input type="number" inputMode="numeric" {...register("specs.refreshRate", positiveNumber("Refresh rate", true))} aria-invalid={!!errors.specs?.refreshRate} placeholder="120" className={input} />{fieldError("specs.refreshRate")}</label>
            <label className={specLabel}>Resolution<input {...register("specs.resolution")} placeholder="QHD+" className={input} /></label>
          </div>

          <p className={specHead}>Performance</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Chipset<input {...register("specs.chipset")} className={input} /></label>
            <label className={specLabel}>Operating system<input {...register("specs.os")} placeholder="Android 15" className={input} /></label>
            <label className={specLabel}>RAM (GB, comma separated)<input {...register("specs.ramGB", positiveList("RAM", true))} aria-invalid={!!errors.specs?.ramGB} placeholder="12" className={input} />{fieldError("specs.ramGB")}</label>
            <label className={specLabel}>Storage (GB, comma separated)<input {...register("specs.storageGB", positiveList("Storage", true))} aria-invalid={!!errors.specs?.storageGB} placeholder="256, 512" className={input} />{fieldError("specs.storageGB")}</label>
          </div>

          <p className={specHead}>Camera</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={`${specLabel} sm:col-span-2`}>Camera (MP, comma separated)<input {...register("specs.cameraMP", positiveList("Camera"))} aria-invalid={!!errors.specs?.cameraMP} placeholder="200, 50, 12" className={input} />{fieldError("specs.cameraMP")}</label>
          </div>

          <p className={specHead}>Battery</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Battery (mAh)<input type="number" inputMode="numeric" {...register("specs.batteryMah", positiveNumber("Battery", true))} aria-invalid={!!errors.specs?.batteryMah} placeholder="5000" className={input} />{fieldError("specs.batteryMah")}</label>
          </div>

          <p className={specHead}>Connectivity</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" {...register("specs.network5g")} className="h-4 w-4 accent-brand" /> 5G
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" {...register("specs.network4g")} className="h-4 w-4 accent-brand" /> 4G
            </label>
            <label className={specLabel}>Wi-Fi<input {...register("specs.wifi")} placeholder="Wi-Fi 7" className={input} /></label>
            <label className={specLabel}>Bluetooth<input {...register("specs.bluetooth")} placeholder="5.3" className={input} /></label>
            <label className={specLabel}>NFC<select {...register("specs.nfc")} className={input}>
              <option value="">Not sure</option><option value="true">Yes</option><option value="false">No</option>
            </select></label>
            <label className={specLabel}>Dual SIM<select {...register("specs.dualSim")} className={input}>
              <option value="">Not sure</option><option value="true">Yes</option><option value="false">No</option>
            </select></label>
            <label className={specLabel}>Fingerprint<select {...register("specs.fingerprint")} className={input}>
              <option value="">Not sure</option><option value="true">Yes</option><option value="false">No</option>
            </select></label>
          </div>

          <p className={specHead}>Body</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={specLabel}>Weight (g)<input type="number" step="0.1" inputMode="decimal" {...register("specs.weightGrams", positiveNumber("Weight"))} aria-invalid={!!errors.specs?.weightGrams} className={input} />{fieldError("specs.weightGrams")}</label>
            <label className={specLabel}>Water resistance<input {...register("specs.waterResistance")} placeholder="IP68" className={input} /></label>
            <label className={`${specLabel} sm:col-span-2`}>Special features (one per line)<textarea {...register("specs.specialFeatures")} rows={3} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand" /></label>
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
                  <button type="button" onClick={() => move(index, -1)} aria-label="Move left" className="inline-flex min-h-6 min-w-6 items-center justify-center text-slate-500">←</button>
                  <button type="button" onClick={() => removeSlot(index)} aria-label="Remove image" className="inline-flex min-h-6 items-center text-xs text-red-600">Remove</button>
                  <button type="button" onClick={() => move(index, 1)} aria-label="Move right" className="inline-flex min-h-6 min-w-6 items-center justify-center text-slate-500">→</button>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">Minimum 3 images. Drag tiles to reorder. The first image is the primary. Crop and resize happen in your browser.</p>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {resumable && (
          <button
            type="button"
            onClick={retryOptions}
            disabled={busy}
            className="mt-2 h-10 rounded-lg border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand/5 disabled:opacity-60"
          >
            Retry options
          </button>
        )}

        <div className="sticky bottom-0 -mx-5 mt-6 flex gap-3 border-t border-slate-100 bg-white/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:px-6">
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
const rowKey = (storage, colour) =>
  `${String(storage || "").trim()}|${String(colour || "").trim()}`.toLowerCase();

// Files picked on a new option row upload after the save creates the variant,
// matched back by storage + colour because that pair is the unique key.
const uploadQueuedVariantImages = async (productId, rows, variants, uploaded) => {
  for (const row of rows) {
    if (!row.queued?.length) continue;
    const key = rowKey(row.storage, row.colour);
    if (uploaded.has(key)) continue;
    const match = (variants || []).find(
      (variant) =>
        rowKey(variant.attributes?.storage, variant.attributes?.colour) === key,
    );
    if (!match) continue;
    const data = new FormData();
    row.queued.forEach((item) => data.append("images", item.file, item.file.name));
    await adminApi.post(`/admin/products/${productId}/variants/${match._id}/images`, data);
    uploaded.add(key);
  }
};

const saveVariants = async (pending) => {
  if (!pending.variants) {
    const patched = await adminApi.patch(`/admin/products/${pending.productId}/variants`, { variants: pending.payload });
    pending.variants = patched.data.variants;
  }
  await uploadQueuedVariantImages(pending.productId, pending.rows, pending.variants, pending.uploaded);
};

export default function AdminProductForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [initial, setInitial] = useState(id ? null : {});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingSave, setPendingSave] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const product = id
          ? await adminApi.get(`/admin/products/${id}`)
          : { data: { product: {} } };
        if (!alive) return;
        setInitial(product.data.product);
      } catch (err) {
        if (alive) setLoadError(err.response?.data?.message || "Could not load this product");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [id]);

  const retryVariants = async () => {
    if (!pendingSave) return { ok: false, message: "Nothing to retry" };
    setBusy(true);
    try {
      await saveVariants(pendingSave);
      setPendingSave(null);
      navigate("/admin/products", { state: { notice: id ? "Product updated" : "Product created" } });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        resumable: true,
        message: `Product saved \u2014 options/images failed: ${err.response?.data?.message || "Could not save options"}`,
      };
    } finally {
      setBusy(false);
    }
  };

  const save = async (data, variantRows) => {
    if (pendingSave) return retryVariants();
    setBusy(true);
    try {
      const response = id
        ? await adminApi.patch(`/admin/products/${id}`, data)
        : await adminApi.post("/admin/products", data);
      const saved = response.data.product;
      const rows = (variantRows || []).filter(
        (row) => String(row.mrp).trim() !== "" && String(row.price).trim() !== "",
      );
      const payload = rows.map((row) => ({
        _id: row._id,
        storage: row.storage,
        colour: row.colour,
        colourHex: row.colourHex,
        mrp: row.mrp,
        price: row.price,
        stock: row.stock,
        images: (row.images || []).map((image) => ({ url: image.url, publicId: image.publicId })),
      }));
      if (saved?._id && rows.length > 0) {
        const uploaded = new Set();
        const pending = { productId: saved._id, rows, payload, uploaded };
        try {
          await saveVariants(pending);
        } catch (err) {
          setPendingSave(pending);
          return {
            ok: false,
            resumable: true,
            message: `Product saved \u2014 options/images failed: ${err.response?.data?.message || "Could not save options"}`,
          };
        }
      }
      navigate("/admin/products", { state: { notice: id ? "Product updated" : "Product created" } });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        errors: err.response?.data?.errors,
        message: err.response?.data?.message || "Could not save",
      };
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <AdminShell title={id ? "Edit product" : "New product"}>
        <PageLoader label="Loading product" className="py-2" />
      </AdminShell>
    );
  }

  if (loadError || !initial) {
    return (
      <AdminShell title={id ? "Edit product" : "New product"}>
        <p className="text-sm text-red-600">{loadError || "Could not load this product"}</p>
        <Link to="/admin/products" className="mt-4 inline-block text-sm font-semibold text-brand">Back to products</Link>
      </AdminShell>
    );
  }

  return (
    <AdminShell title={id ? "Edit product" : "New product"} subtitle={id ? initial.name : "Catalogue, images and pricing"}>
      <div className="mx-auto w-full max-w-[820px]">
        <Link to="/admin/products" className="mb-3 inline-block text-xs font-semibold text-brand hover:underline">Back to products</Link>
        <ProductEditor initial={initial} busy={busy} onSave={save} onRetryOptions={retryVariants} onCancel={() => navigate("/admin/products")} />
      </div>
    </AdminShell>
  );
}
