"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input, Select } from "./ui";
import { addAngle, addProduct, inviteUser, removeAngle, saveThresholds, setProductActive, updateMember, updateOwnName } from "@/app/(app)/settings/actions";
import { ROLE_LABELS, type AppRole } from "@/lib/domain";
import type { PerformanceThresholds } from "@/lib/labels";
import type { ActionResult } from "@/lib/auth";
import { createClient } from "@/lib/supabase/browser";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  return { pending, msg, run };
}

export function InviteForm() {
  const { pending, msg, run } = useAction();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AppRole>("creative");
  return (
    <form className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_180px_auto]" onSubmit={(e) => { e.preventDefault(); run(() => inviteUser({ email, name, role }), () => { setEmail(""); setName(""); }); }}>
      <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@getcandii.in" aria-label="E-mail" />
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" />
      <Select value={role} onChange={(e) => setRole(e.target.value as AppRole)} aria-label="Role">
        {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Select>
      <Button disabled={pending}>{pending ? "Inviting…" : "Invite"}</Button>
      {msg && <Alert tone={msg.ok ? "good" : "bad"} className="sm:col-span-4">{msg.text}</Alert>}
    </form>
  );
}

export function MemberControls({ id, role, active, isSelf }: { id: string; role: AppRole | null; active: boolean; isSelf: boolean }) {
  const { pending, msg, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={role ?? ""} disabled={pending} className="h-9 w-auto" onChange={(e) => run(() => updateMember(id, { role: e.target.value }))} aria-label="Role">
        {!role && <option value="">No access</option>}
        {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Select>
      {!isSelf && (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => updateMember(id, { active: !active }))}>
          {active ? "Deactivate" : "Reactivate"}
        </Button>
      )}
      {msg && !msg.ok && <span className="text-xs text-bad">{msg.text}</span>}
    </div>
  );
}

export function OwnNameForm({ name }: { name: string }) {
  const { pending, msg, run } = useAction();
  const [v, setV] = useState(name);
  return (
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => updateOwnName(v)); }}>
      <Input value={v} onChange={(e) => setV(e.target.value)} className="max-w-xs" aria-label="Your name" />
      <Button variant="secondary" disabled={pending}>Save</Button>
      {msg && <span className={msg.ok ? "self-center text-xs text-good" : "self-center text-xs text-bad"}>{msg.text}</span>}
    </form>
  );
}

export function PasswordForm() {
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (pw.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
    if (pw !== again) return setMsg({ ok: false, text: "The two passwords don't match." });
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setPw("");
    setAgain("");
    setMsg({ ok: true, text: "Password saved. You can now sign in with your e-mail and this password." });
  }
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={submit}>
      <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" className="max-w-xs" aria-label="New password" />
      <Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} placeholder="Repeat password" className="max-w-xs" aria-label="Repeat password" />
      <Button variant="secondary" disabled={busy}>{busy ? "Saving…" : "Set password"}</Button>
      {msg && <span className={msg.ok ? "text-xs text-good" : "text-xs text-bad"}>{msg.text}</span>}
    </form>
  );
}

export function ProductForm() {
  const { pending, msg, run } = useAction();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  return (
    <form className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px_auto]" onSubmit={(e) => { e.preventDefault(); run(() => addProduct({ name, code }), () => { setName(""); setCode(""); }); }}>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Candii Sleep" required aria-label="Product name" />
      <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 3))} placeholder="SLP" required aria-label="3-letter code" />
      <Button variant="secondary" disabled={pending}>Add product</Button>
      {msg && <Alert tone={msg.ok ? "good" : "bad"} className="sm:col-span-3">{msg.text}</Alert>}
    </form>
  );
}

export function ProductToggle({ id, active }: { id: string; active: boolean }) {
  const { pending, run } = useAction();
  return <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setProductActive(id, !active))}>{active ? "Hide from uploads" : "Show in uploads"}</Button>;
}

export function AngleForm() {
  const { pending, msg, run } = useAction();
  const [v, setV] = useState("");
  return (
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addAngle(v), () => setV("")); }}>
      <Input value={v} onChange={(e) => setV(e.target.value)} placeholder="New angle" className="max-w-xs" required aria-label="New angle" />
      <Button variant="secondary" disabled={pending}>Add</Button>
      {msg && !msg.ok && <span className="self-center text-xs text-bad">{msg.text}</span>}
    </form>
  );
}

export function RemoveAngle({ name }: { name: string }) {
  const { pending, msg, run } = useAction();
  return (
    <>
      <button className="ml-1 text-ink-3 hover:text-bad disabled:opacity-50" disabled={pending} onClick={() => run(() => removeAngle(name))} aria-label={`Remove ${name}`} title="Remove">×</button>
      {msg && !msg.ok && <span className="ml-1 text-xs text-bad">{msg.text}</span>}
    </>
  );
}

const THRESHOLD_FIELDS: { key: keyof PerformanceThresholds; label: string; hint: string }[] = [
  { key: "minSpendForSignal", label: "Minimum spend to judge (₹)", hint: "Below this AND the purchase minimum = Insufficient Data" },
  { key: "minPurchasesForSignal", label: "Minimum purchases to judge", hint: "" },
  { key: "winnerMinSpend", label: "Winner: minimum spend (₹)", hint: "Needed for Strong Performer" },
  { key: "winnerMinPurchases", label: "Winner: minimum purchases", hint: "" },
  { key: "targetRoas", label: "Target ROAS (x)", hint: "At or above = good" },
  { key: "breakEvenRoas", label: "Break-even ROAS (x)", hint: "Below = losing money" },
  { key: "highSpend", label: "High spend (₹)", hint: "For High Spend, Low Return" },
  { key: "highCtr", label: "High link CTR (%)", hint: "For High CTR, low conversion" },
  { key: "lowCtr", label: "Low link CTR (%)", hint: "" },
  { key: "minClicksForConversion", label: "Minimum link clicks to judge conversion", hint: "" },
  { key: "lowConversionRate", label: "Low click→purchase rate (%)", hint: "" },
];

export function ThresholdsForm({ values, readOnly }: { values: PerformanceThresholds; readOnly: boolean }) {
  const { pending, msg, run } = useAction();
  const [v, setV] = useState(values);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => saveThresholds(v as unknown as Record<string, number>)); }}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {THRESHOLD_FIELDS.map((t) => (
          <Field key={t.key} label={t.label} hint={t.hint || undefined}>
            <Input type="number" step="any" min={0} value={v[t.key]} disabled={readOnly} onChange={(e) => setV({ ...v, [t.key]: Number(e.target.value) })} />
          </Field>
        ))}
      </div>
      {!readOnly && <Button disabled={pending}>{pending ? "Saving…" : "Save thresholds"}</Button>}
      {msg && <span className={msg.ok ? "ml-3 text-sm text-good" : "ml-3 text-sm text-bad"}>{msg.text}</span>}
    </form>
  );
}
