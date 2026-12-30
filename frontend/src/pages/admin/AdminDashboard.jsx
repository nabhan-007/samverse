import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import adminApi from "../../api/admin";
import AdminShell from "../../components/admin/AdminShell";
import { rupees } from "../../utils/money";

const CHART = { width: 720, height: 260, top: 16, bottom: 32, side: 8 };

const TOP_TABLES = [
  { key: "products", title: "Top 10 products", empty: "No product sales yet." },
  { key: "categories", title: "Top 10 categories", empty: "No category sales yet." },
  { key: "brands", title: "Top 10 brands", empty: "No brand sales yet." },
];

function SalesChart({ chart }) {
  const buckets = chart?.buckets || [];
  const values = buckets.map((bucket) => bucket.sales);
  const maxVal = Math.max(1, ...values);
  const totalSales = values.reduce((sum, value) => sum + value, 0);
  const totalOrders = buckets.reduce((sum, bucket) => sum + bucket.orders, 0);
  const plotWidth = CHART.width - CHART.side * 2;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const baseline = CHART.top + plotHeight;
  const step = plotWidth / Math.max(buckets.length, 1);
  const barWidth = Math.min(step * 0.55, 48);
  const spanLabel =
    chart?.period === "monthly"
      ? String(chart.year)
      : `${buckets[0]?.label ?? ""} to ${chart?.year ?? ""}`;
  const ariaLabel = `${chart?.period === "monthly" ? "Monthly" : "Yearly"} sales for ${spanLabel}: total ${rupees(totalSales)} across ${totalOrders} ${totalOrders === 1 ? "order" : "orders"}`;

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        role="img"
        aria-label={ariaLabel}
        className="h-64 w-full min-w-[620px]"
      >
        {[0.5, 1].map((fraction) => {
          const y = CHART.top + plotHeight * (1 - fraction);
          return (
            <line
              key={fraction}
              x1={CHART.side}
              y1={y}
              x2={CHART.width - CHART.side}
              y2={y}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
          );
        })}
        {buckets.map((bucket, index) => {
          const rawHeight = bucket.sales > 0 ? (bucket.sales / maxVal) * plotHeight : 0;
          const height = bucket.sales > 0 ? Math.max(rawHeight, 2) : 0;
          const x = CHART.side + index * step + (step - barWidth) / 2;
          const y = baseline - height;
          return (
            <g key={bucket.key}>
              {height > 0 && (
                <rect x={x} y={y} width={barWidth} height={height} rx="4" fill="#1a44d6">
                  <title>{`${bucket.label}: ${rupees(bucket.sales)} · ${bucket.orders} ${bucket.orders === 1 ? "order" : "orders"}`}</title>
                </rect>
              )}
              <text
                x={CHART.side + index * step + step / 2}
                y={CHART.height - 10}
                textAnchor="middle"
                fontSize="12"
                fill="#64748b"
              >
                {bucket.label}
              </text>
            </g>
          );
        })}
        <line
          x1={CHART.side}
          y1={baseline}
          x2={CHART.width - CHART.side}
          y2={baseline}
          stroke="#94a3b8"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}

export default function AdminDashboard() {
  const [period, setPeriod] = useState("monthly");
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await adminApi.get("/admin/reports/dashboard", {
          params: { period, year },
        });
        if (!alive) return;
        setData(data.data);
        setError("");
      } catch (err) {
        if (!alive) return;
        setError(err.response?.data?.message || "Could not load the dashboard");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [period, year, refresh]);

  const yearOptions = data?.years?.length ? [...data.years] : [];
  if (!yearOptions.includes(Number(year))) yearOptions.unshift(Number(year));

  return (
    <AdminShell title="Dashboard" subtitle="Sales chart and all-time best sellers">
      <div className="space-y-4">
        <section className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Chart view
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                ["monthly", "Monthly"],
                ["yearly", "Yearly"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPeriod(value)}
                  aria-pressed={period === value}
                  className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                    period === value
                      ? "bg-brand text-white"
                      : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Year
              <select
                value={year}
                onChange={(event) => setYear(event.target.value)}
                className="mt-1 block h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal normal-case tracking-normal text-slate-700 outline-none focus:border-brand"
              >
                {yearOptions.map((option) => (
                  <option key={option} value={String(option)}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <Link
              to="/admin/reports"
              className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark"
            >
              Ledger book
            </Link>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setRefresh((count) => count + 1)}
              className="rounded-lg border border-red-200 px-3 py-1 text-xs font-semibold"
            >
              Try again
            </button>
          </div>
        )}

        {!data && loading && <p className="text-sm text-slate-500">Loading dashboard...</p>}

        {data && (
          <div className={`space-y-4 transition ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
            <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="border-b border-slate-200/80 px-4 py-4 md:px-5">
                <h2 className="text-sm font-semibold text-ink">Sales chart</h2>
                <p className="text-xs text-slate-500">
                  {data.chart.period === "monthly" ? "Monthly" : "Yearly"} sales (excludes
                  cancelled orders)
                </p>
              </div>
              <div className="grid gap-4 p-4 md:p-5 lg:grid-cols-[1.6fr_1fr]">
                <SalesChart chart={data.chart} />
                <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200/80">
                  <table aria-label="Chart values" className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-slate-50/95 text-[11px] uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Period</th>
                        <th className="px-3 py-2 text-right">Orders</th>
                        <th className="px-3 py-2 text-right">Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.chart.buckets.map((bucket) => (
                        <tr key={bucket.key} className="border-t border-slate-100">
                          <td className="px-3 py-1.5 text-slate-600">{bucket.label}</td>
                          <td className="px-3 py-1.5 text-right text-slate-600">
                            {bucket.orders}
                          </td>
                          <td className="px-3 py-1.5 text-right font-medium text-ink">
                            {rupees(bucket.sales)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            <div className="grid gap-4 xl:grid-cols-3">
              {TOP_TABLES.map((table) => {
                const rows = data.tops?.[table.key] || [];
                return (
                  <section
                    key={table.key}
                    className="rounded-2xl border border-slate-200/80 bg-white shadow-sm"
                  >
                    <div className="border-b border-slate-200/80 px-4 py-4">
                      <h2 className="text-sm font-semibold text-ink">
                        {table.title} <span className="font-normal text-slate-400">(All-time)</span>
                      </h2>
                    </div>
                    {rows.length === 0 ? (
                      <p className="px-4 py-10 text-center text-sm text-slate-500">{table.empty}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-400">
                            <tr>
                              <th className="w-10 px-4 py-2.5">#</th>
                              <th className="px-4 py-2.5">Name</th>
                              <th className="px-4 py-2.5 text-right">Units</th>
                              <th className="px-4 py-2.5 text-right">Revenue</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((row, index) => (
                              <tr
                                key={`${row.id}-${row.name}-${index}`}
                                className="border-t border-slate-100"
                              >
                                <td className="px-4 py-2.5 text-slate-400">{index + 1}</td>
                                <td className="max-w-[220px] truncate px-4 py-2.5 font-medium text-ink">
                                  {row.name}
                                </td>
                                <td className="px-4 py-2.5 text-right text-slate-600">
                                  {row.qty}
                                </td>
                                <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-600">
                                  {rupees(row.revenue)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
            <p className="text-xs text-slate-500">
              All-time best sellers ranked by units sold, with revenue as the tie-breaker. Revenue
              is units × selling price after offer discount, before coupon. Cancelled orders and
              cancelled lines are excluded; returned units stay counted.
            </p>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
