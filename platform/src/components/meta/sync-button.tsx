"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "../ui";

export function SyncNowButton({ label = "Sync Meta Ads" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start">
      <Button
        variant="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const res = await fetch("/api/meta/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "sync" }) });
          const j = await res.json().catch(() => ({}));
          setBusy(false);
          setMsg(j.ok ? `Synced ${j.processed ?? 0} rows` : j.error ?? "Sync failed");
          router.refresh();
        }}
      >
        <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} /> {busy ? "Syncing…" : label}
      </Button>
      {msg && <span className="mt-1 text-xs text-ink-2">{msg}</span>}
    </span>
  );
}

export function TestConnectionButton() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await fetch("/api/meta/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "test" }) });
          const j = await res.json().catch(() => ({}));
          setBusy(false);
          setMsg(j.ok ? { ok: true, text: `Connected to “${j.account.name}” (${j.account.currency}, ${j.account.timezone})` } : { ok: false, text: j.error ?? "Failed" });
        }}
      >
        {busy ? "Testing…" : "Test connection"}
      </Button>
      {msg && <span className={msg.ok ? "text-xs text-good" : "text-xs text-bad"}>{msg.text}</span>}
    </span>
  );
}
