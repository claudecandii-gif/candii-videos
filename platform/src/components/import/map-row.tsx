"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Select } from "../ui";
import { mapAdToCreative } from "@/app/(app)/performance/actions";

export function MapAdControl({ metaAdId, creatives, suggested }: { metaAdId: string; creatives: { id: string; creative_code: string; name: string }[]; suggested?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(suggested ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex min-w-72 flex-wrap gap-2">
      <Select value={value} onChange={(e) => setValue(e.target.value)} className="h-9 flex-1" aria-label={`Creative for ad ${metaAdId}`}>
        <option value="">Choose creative…</option>
        {creatives.map((c) => <option key={c.id} value={c.id}>{c.creative_code} — {c.name}</option>)}
      </Select>
      <Button
        size="sm"
        className="h-9"
        disabled={!value || pending}
        onClick={() =>
          start(async () => {
            const r = await mapAdToCreative(metaAdId, value);
            if (!r.ok) setError(r.error);
            else router.refresh();
          })
        }
      >
        {pending ? "Mapping…" : "Map"}
      </Button>
      {error && <p className="w-full text-xs text-bad">{error}</p>}
    </div>
  );
}
