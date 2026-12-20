"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pause, Play, Square } from "lucide-react";
import { Button, Input } from "../ui";
import { changeDeploymentStatus } from "@/app/(app)/deployments/actions";
import { todayIso } from "@/lib/dates";
import type { DeploymentStatus } from "@/lib/domain";

/** Pause / resume / stop. A resume re-opens the SAME deployment (no new test). */
export function DeploymentStatusControl({ id, status, minDate }: { id: string; status: DeploymentStatus; minDate: string }) {
  const router = useRouter();
  const [target, setTarget] = useState<DeploymentStatus | null>(null);
  const [date, setDate] = useState(todayIso());
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const actions: { s: DeploymentStatus; label: string; Icon: typeof Play }[] =
    status === "active"
      ? [{ s: "paused", label: "Pause", Icon: Pause }, { s: "completed", label: "Stop permanently", Icon: Square }]
      : status === "paused" || status === "scheduled"
        ? [{ s: "active", label: status === "scheduled" ? "Mark launched" : "Resume", Icon: Play }, { s: "completed", label: "Mark completed", Icon: Square }]
        : status === "completed"
          ? [{ s: "active", label: "Reactivate", Icon: Play }, { s: "archived", label: "Archive", Icon: Square }]
          : [];
  if (!actions.length) return null;

  if (!target) {
    return (
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button key={a.s} variant="secondary" size="sm" onClick={() => setTarget(a.s)}>
            <a.Icon className="size-3.5" /> {a.label}
          </Button>
        ))}
        {status !== "completed" && (
          <Button variant="ghost" size="sm" onClick={() => setTarget("rejected")}>Rejected by Meta</Button>
        )}
      </div>
    );
  }
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-lg bg-plane p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await changeDeploymentStatus(id, target, date, reason);
          if (!r.ok) return setError(r.error);
          setTarget(null);
          setError(null);
          router.refresh();
        });
      }}
    >
      <label className="text-xs">
        <span className="mb-1 block font-medium">Effective date</span>
        <Input type="date" value={date} min={minDate} max={todayIso()} onChange={(e) => setDate(e.target.value)} className="h-9 w-40" required />
      </label>
      <label className="min-w-40 flex-1 text-xs">
        <span className="mb-1 block font-medium">Reason (optional)</span>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} className="h-9" maxLength={200} placeholder={target === "paused" ? "e.g. CPA too high" : ""} />
      </label>
      <Button size="sm" className="h-9" disabled={pending}>{pending ? "Saving…" : "Confirm"}</Button>
      <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => setTarget(null)}>Cancel</Button>
      {error && <p className="w-full text-xs text-bad">{error}</p>}
    </form>
  );
}
