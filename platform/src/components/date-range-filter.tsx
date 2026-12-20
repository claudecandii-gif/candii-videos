"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { DATE_PRESETS } from "@/lib/dates";
import { Button, Input, Select } from "./ui";

/** One row of filters above the content it scopes; state lives in the URL. */
export function DateRangeFilter({ preset, from, to, allowLifetime = true }: { preset: string; from: string | null; to: string | null; allowLifetime?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [p, setP] = useState(preset);
  const [a, setA] = useState(from ?? "");
  const [b, setB] = useState(to ?? "");
  const go = (next: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    Object.entries(next).forEach(([k, v]) => (v ? q.set(k, v) : q.delete(k)));
    router.push(`${path}?${q.toString()}`);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={p}
        aria-label="Date range"
        className="h-9 w-auto"
        onChange={(e) => {
          setP(e.target.value);
          if (e.target.value !== "custom") go({ range: e.target.value, from: null, to: null });
        }}
      >
        {DATE_PRESETS.filter((d) => allowLifetime || d.value !== "lifetime").map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
      </Select>
      {p === "custom" && (
        <>
          <Input type="date" value={a} onChange={(e) => setA(e.target.value)} className="h-9 w-40" aria-label="From" />
          <Input type="date" value={b} onChange={(e) => setB(e.target.value)} className="h-9 w-40" aria-label="To" />
          <Button size="sm" className="h-9" variant="secondary" onClick={() => go({ range: "custom", from: a, to: b })}>Apply</Button>
        </>
      )}
    </div>
  );
}
