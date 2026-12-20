"use client";
import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "../ui";
import * as f from "@/lib/format";

/** Chart chrome (light surface), from the validated reference palette. */
const C = { series: "#257de0", grid: "#e7e7e7", axis: "#666666", ink: "#191919", surface: "#ffffff" };

export interface DailyPoint {
  date: string;
  spend: number | null;
  purchases: number | null;
  roas: number | null;
  cpa: number | null;
  ctr: number | null;
  impressions: number | null;
  linkClicks?: number | null;
  purchaseValue?: number | null;
}

type MetricKey = "spend" | "purchases" | "roas" | "cpa" | "ctr" | "impressions";
const METRICS: { key: MetricKey; label: string; fmt: (v: number | null) => string; kind: "bar" | "area" }[] = [
  { key: "spend", label: "Spend", fmt: (v) => f.money(v), kind: "bar" },
  { key: "purchases", label: "Purchases", fmt: (v) => f.count(v), kind: "bar" },
  { key: "roas", label: "ROAS", fmt: (v) => f.roas(v), kind: "area" },
  { key: "cpa", label: "CPA", fmt: (v) => f.money(v), kind: "area" },
  { key: "ctr", label: "CTR (link)", fmt: (v) => f.pct(v), kind: "area" },
  { key: "impressions", label: "Impressions", fmt: (v) => f.count(v), kind: "bar" },
];

function shortDate(iso: string) {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

function ChartTooltip({ active, payload, label, fmt, name }: { active?: boolean; payload?: { value: number | null }[]; label?: string; fmt: (v: number | null) => string; name: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-md">
      <p className="font-semibold tabular">{fmt(payload[0].value ?? null)}</p>
      <p className="text-xs text-ink-2">
        {name} · {label ? f.date(label) : ""}
      </p>
    </div>
  );
}

/** One metric per chart (never a second y-axis); choose the metric with the segmented control. */
export function MetricChart({ data, metrics = METRICS.map((m) => m.key), height = 240, initial = "spend" }: { data: DailyPoint[]; metrics?: MetricKey[]; height?: number; initial?: MetricKey }) {
  const [key, setKey] = useState<MetricKey>(initial);
  const [table, setTable] = useState(false);
  const m = METRICS.find((x) => x.key === key)!;
  const available = METRICS.filter((x) => metrics.includes(x.key));
  const series = useMemo(() => data.map((d) => ({ date: d.date, value: d[key] })), [data, key]);
  const hasValues = series.some((s) => s.value !== null);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg bg-line-2 p-0.5" role="tablist" aria-label="Metric">
          {available.map((x) => (
            <button
              key={x.key}
              role="tab"
              aria-selected={x.key === key}
              onClick={() => setKey(x.key)}
              className={cn("rounded-md px-2.5 py-1 text-xs font-medium", x.key === key ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink")}
            >
              {x.label}
            </button>
          ))}
        </div>
        <button onClick={() => setTable(!table)} className="ml-auto text-xs font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline">
          {table ? "Show chart" : "Show table"}
        </button>
      </div>
      {data.length === 0 ? (
        <div className="grid place-items-center rounded-lg bg-plane text-sm text-ink-3" style={{ height }}>No performance data in this period</div>
      ) : table ? (
        <div className="max-h-80 overflow-auto rounded-lg border border-line-2">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface">
              <tr>
                <th className="px-3 py-2 text-left text-xs font-medium text-ink-3">Date</th>
                {available.map((x) => <th key={x.key} className="px-3 py-2 text-right text-xs font-medium text-ink-3">{x.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.date} className="border-t border-line-2">
                  <td className="px-3 py-1.5 whitespace-nowrap">{f.date(d.date)}</td>
                  {available.map((x) => <td key={x.key} className="px-3 py-1.5 text-right tabular">{x.fmt(d[x.key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : !hasValues ? (
        <div className="grid place-items-center rounded-lg bg-plane text-sm text-ink-3" style={{ height }}>{m.label} is not available for this period (N/A)</div>
      ) : (
        <div style={{ height }} aria-label={`${m.label} per day`} role="img">
          <ResponsiveContainer width="100%" height="100%">
            {m.kind === "bar" ? (
              <BarChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis tickFormatter={(v) => f.compact(v)} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
                <Tooltip cursor={{ fill: "#257de014" }} content={<ChartTooltip fmt={m.fmt} name={m.label} />} />
                <Bar dataKey="value" fill={C.series} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            ) : (
              <AreaChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="fillSeries" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.series} stopOpacity={0.18} />
                    <stop offset="100%" stopColor={C.series} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis tickFormatter={(v) => (key === "ctr" ? `${v}%` : key === "roas" ? `${v}x` : f.compact(v))} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
                <Tooltip cursor={{ stroke: C.axis, strokeWidth: 1 }} content={<ChartTooltip fmt={m.fmt} name={m.label} />} />
                <Area type="monotone" dataKey="value" stroke={C.series} strokeWidth={2} fill="url(#fillSeries)" connectNulls={false} dot={series.length < 20 ? { r: 4, fill: C.series, stroke: C.surface, strokeWidth: 2 } : false} activeDot={{ r: 5, stroke: C.surface, strokeWidth: 2 }} />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
