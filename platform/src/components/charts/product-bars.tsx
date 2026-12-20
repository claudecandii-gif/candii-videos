"use client";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import * as f from "@/lib/format";

const C = { grid: "#e7e7e7", axis: "#666666" };
const FORMATS = { money: (v: number | null) => f.money(v), count: (v: number | null) => f.count(v), roas: (v: number | null) => f.roas(v) };
export type EntityFormat = keyof typeof FORMATS;

/** Horizontal bars, one per entity; colour follows the entity (product), not its rank. */
export function EntityBars({ rows, format: fmt, height }: { rows: { name: string; value: number | null; color: string }[]; format: EntityFormat; height?: number }) {
  const format = FORMATS[fmt];
  const data = rows.map((r) => ({ ...r, v: r.value ?? 0, label: format(r.value) }));
  return (
    <div style={{ height: height ?? Math.max(120, rows.length * 44) }} role="img" aria-label={rows.map((r) => `${r.name}: ${format(r.value)}`).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 72, bottom: 0, left: 0 }} barCategoryGap={8}>
          <CartesianGrid horizontal={false} stroke={C.grid} />
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={110} tick={{ fill: "#191919", fontSize: 13 }} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: "#0000000a" }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-md">
                  <p className="font-semibold tabular">{format((payload[0].payload as { value: number | null }).value)}</p>
                  <p className="text-xs text-ink-2">{(payload[0].payload as { name: string }).name}</p>
                </div>
              ) : null
            }
          />
          <Bar dataKey="v" radius={[0, 4, 4, 0]} maxBarSize={24}>
            <LabelList dataKey="label" position="right" fill="#191919" fontSize={12} />
            {data.map((d) => <Cell key={d.name} fill={d.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
