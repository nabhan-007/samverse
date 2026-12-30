import { useEffect, useState } from "react";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import { rupees } from "../../utils/money";

const PRESETS = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "yearly", label: "Yearly" },
  { value: "custom", label: "Custom" },
];

const STATS = [
  ["Sales count", "salesCount", "count"],
  ["Base value", "baseValue", "money"],
  ["Offer discount", "itemDiscount", "money"],
  ["Order amount", "orderAmount", "money"],
  ["Coupon discount", "couponDiscount", "money"],
  ["Total discount", "totalDiscount", "money"],
  ["Net sales", "netSales", "money"],
  ["Refunded", "totalRefunded", "money"],
  ["Net realized", "netRealized", "money"],
];

const ORDER_COLUMNS = [
  ["Order ref", "orderRef"],
  ["Date", "date"],
  ["Customer", "customer"],
  ["Status", "status"],
  ["Payment", "paymentMethod"],
  ["Order amount", "orderAmount", "money"],
  ["Offer discount", "itemDiscount", "money"],
  ["Coupon discount", "couponDiscount", "money"],
  ["Net sales", "netSales", "money"],
  ["Refunded", "refundedAmount", "money"],
  ["Net realized", "netRealized", "money"],
];

const pad = (value) => String(value).padStart(2, "0");

const todayInput = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const filenameFrom = (headers, kind, format, range) => {
  const header = headers?.["content-disposition"] || headers?.["Content-Disposition"];
  const match = /filename="([^"]+)"/.exec(String(header || ""));
  if (match) return match[1];
  const prefix = kind === "ledger" ? "samverse-ledger" : "samverse-sales";
  if (range?.from) {
    const stem = range.from === range.to ? range.from : `${range.from}-to-${range.to}`;
    return `${prefix}-${stem}.${format}`;
  }
  return `${prefix}.${format}`;
};

const cellValue = (row, [, key, kind]) => {
  if (kind === "money") return rupees(row[key]);
  if (key === "customer") return row.customer || "—";
  if (key === "paymentMethod") return `${row.paymentMethod} / ${row.paymentStatus}`;
  return row[key] ?? "—";
};

export default function AdminReports() {
  const [preset, setPreset] = useState("daily");
  const [from, setFrom] = useState(todayInput);
  const [to, setTo] = useState(todayInput);
  const [page, setPage] = useState(1);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [downloading, setDownloading] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      if (preset === "custom" && (!from || !to)) {
        setReport(null);
        setLoading(false);
        setError("Choose both a from date and a to date");
        return;
      }
      setLoading(true);
      setError("");
      const params = { preset, page, limit: 50 };
      if (preset === "custom") {
        params.from = from;
        params.to = to;
      }
      try {
        const { data } = await adminApi.get("/admin/reports/sales", { params });
        if (!alive) return;
        setReport(data.data);
        setError("");
      } catch (err) {
        if (!alive) return;
        setReport(null);
        setError(err.response?.data?.message || "Could not load the sales report");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [preset, from, to, page]);

  const choosePreset = (value) => {
    setPreset(value);
    setPage(1);
    setActionError("");
  };

  const download = async (kind, format) => {
    if (!report) return;
    const key = `${kind}-${format}`;
    setDownloading(key);
    setActionError("");
    const { preset: rangePreset, from: rangeFrom, to: rangeTo } = report.range;
    const params = {
      preset: rangePreset,
      ...(rangePreset === "custom" ? { from: rangeFrom, to: rangeTo } : {}),
      format,
    };
    try {
      const url =
        kind === "ledger" ? "/admin/reports/ledger/export" : "/admin/reports/sales/export";
      const response = await adminApi.get(url, { params, responseType: "blob" });
      const blob =
        response.data instanceof Blob ? response.data : new Blob([response.data]);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filenameFrom(response.headers, kind, format, report.range);
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Firefox cancels a download when the object URL is revoked immediately.
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      let message = `Could not download the ${format.toUpperCase()} file`;
      const payload = err.response?.data;
      if (payload instanceof Blob) {
        try {
          const parsed = JSON.parse(await payload.text());
          if (parsed?.message) message = parsed.message;
        } catch {
          // Keep the fallback for a non-JSON error body.
        }
      } else if (payload?.message) {
        message = payload.message;
      }
      setActionError(message);
    } finally {
      setDownloading("");
    }
  };

  const downloadsDisabled = loading || !report || Boolean(downloading);
  const downloadButton = (kind, format, label) => {
    const key = `${kind}-${format}`;
    return (
      <button
        type="button"
        onClick={() => download(kind, format)}
        disabled={downloadsDisabled}
        className="h-10 rounded-lg border border-slate-200 px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {downloading === key ? "Preparing..." : label}
      </button>
    );
  };

  return (
    <AdminShell title="Reports" subtitle="Sales reports and ledger book">
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Report period
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESETS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => choosePreset(option.value)}
                    aria-pressed={preset === option.value}
                    className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                      preset === option.value
                        ? "bg-brand text-white"
                        : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {preset === "custom" && (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  From
                  <input
                    type="date"
                    value={from}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      setPage(1);
                    }}
                    className="mt-1 block h-10 rounded-lg border border-slate-200 px-3 text-sm font-normal normal-case tracking-normal text-slate-700 outline-none focus:border-brand"
                  />
                </label>
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  To
                  <input
                    type="date"
                    value={to}
                    onChange={(event) => {
                      setTo(event.target.value);
                      setPage(1);
                    }}
                    className="mt-1 block h-10 rounded-lg border border-slate-200 px-3 text-sm font-normal normal-case tracking-normal text-slate-700 outline-none focus:border-brand"
                  />
                </label>
              </div>
            )}
          </div>
          {report && (
            <p className="mt-3 text-sm text-slate-500">
              <span className="font-semibold capitalize text-slate-700">
                {report.range.preset}
              </span>{" "}
              · {report.range.label}
            </p>
          )}
        </section>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
            {error}
          </p>
        )}
        {actionError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
            {actionError}
          </p>
        )}

        {!report && loading && <p className="text-sm text-slate-500">Loading report...</p>}

        {report && (
          <div className={`space-y-4 transition ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {STATS.map(([label, key, kind]) => (
                <div
                  key={key}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
                >
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {label}
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tracking-tight text-ink">
                    {kind === "money"
                      ? rupees(report.summary[key])
                      : report.summary[key]}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-slate-500">
              Base value is the order amount before offer savings. Order amount counts active
              lines only. Net sales is the order total less cancelled and returned lines; net
              realized also deducts wallet refunds not already covered by those lines. Cancelled
              orders are excluded.
            </p>

            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-ink">Download reports</h2>
                  <p className="text-xs text-slate-500">
                    Exports cover the {report.range.label} range.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Sales
                  </span>
                  {downloadButton("sales", "pdf", "Download PDF")}
                  {downloadButton("sales", "xlsx", "Download Excel")}
                  <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Ledger
                  </span>
                  {downloadButton("ledger", "pdf", "Ledger PDF")}
                  {downloadButton("ledger", "xlsx", "Ledger Excel")}
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="border-b border-slate-200/80 px-4 py-4 md:px-5">
                <h2 className="text-sm font-semibold text-ink">Coupon breakdown</h2>
                <p className="text-xs text-slate-500">
                  Coupon deductions across refunded and returned orders in this range.
                </p>
              </div>
              {report.coupons.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-500">
                  No coupons used in this range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="px-4 py-3 md:px-5">Code</th>
                        <th className="px-4 py-3 text-right md:px-5">Uses</th>
                        <th className="px-4 py-3 text-right md:px-5">Total discount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.coupons.map((coupon) => (
                        <tr key={coupon.code} className="border-t border-slate-100">
                          <td className="px-4 py-3 font-semibold text-ink md:px-5">
                            {coupon.code}
                          </td>
                          <td className="px-4 py-3 text-right md:px-5">{coupon.uses}</td>
                          <td className="px-4 py-3 text-right md:px-5">
                            {rupees(coupon.discount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-4 md:px-5">
                <div>
                  <h2 className="text-sm font-semibold text-ink">Orders</h2>
                  <p className="text-xs text-slate-500">
                    {report.pagination.total}{" "}
                    {report.pagination.total === 1 ? "order" : "orders"} in range
                  </p>
                </div>
              </div>
              {report.rows.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-slate-500">
                  No orders in this range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-400">
                      <tr>
                        {ORDER_COLUMNS.map(([label, , kind]) => (
                          <th
                            key={label}
                            className={`whitespace-nowrap px-4 py-3 md:px-5 ${
                              kind === "money" ? "text-right" : ""
                            }`}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.rows.map((row) => (
                        <tr key={row.orderRef} className="border-t border-slate-100">
                          {ORDER_COLUMNS.map((column) => (
                            <td
                              key={column[1]}
                              className={`whitespace-nowrap px-4 py-3 md:px-5 ${
                                column[2] === "money" ? "text-right" : ""
                              } ${column[1] === "orderRef" ? "font-semibold text-ink" : ""} ${
                                column[1] === "status" || column[1] === "paymentMethod"
                                  ? "capitalize"
                                  : ""
                              }`}
                            >
                              {cellValue(row, column)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 px-4 py-3 md:px-5">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(current - 1, 1))}
                  disabled={page <= 1 || loading}
                  className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-sm text-slate-500">
                  Page {report.pagination.page} of {report.pagination.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((current) => current + 1)}
                  disabled={page >= report.pagination.totalPages || loading}
                  className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
