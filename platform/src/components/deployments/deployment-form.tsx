"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "../ui";
import { createDeployment, findAdsets } from "@/app/(app)/deployments/actions";
import { DEPLOYMENT_STATUSES, DEPLOYMENT_STATUS_LABELS } from "@/lib/domain";
import { suggestedAdName } from "@/lib/creative-code";
import { todayIso } from "@/lib/dates";

type Adset = Awaited<ReturnType<typeof findAdsets>>[number];

export function DeploymentForm({ creatives, initialCreativeId }: { creatives: { id: string; creative_code: string; name: string; tests: number }[]; initialCreativeId?: string }) {
  const router = useRouter();
  const [creativeId, setCreativeId] = useState(initialCreativeId ?? "");
  const [campaignId, setCampaignId] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [objective, setObjective] = useState("");
  const [adsetId, setAdsetId] = useState("");
  const [adsetName, setAdsetName] = useState("");
  const [audience, setAudience] = useState("");
  const [adName, setAdName] = useState("");
  const [adNameTouched, setAdNameTouched] = useState(false);
  const [lookup, setLookup] = useState("");
  const [options, setOptions] = useState<Adset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const creative = useMemo(() => creatives.find((c) => c.id === creativeId), [creatives, creativeId]);
  useEffect(() => {
    if (creative && !adNameTouched) setAdName(suggestedAdName(creative.creative_code, creative.name, creative.tests + 1));
  }, [creative, adNameTouched]);
  useEffect(() => {
    const t = setTimeout(() => void findAdsets(lookup).then(setOptions), 250);
    return () => clearTimeout(t);
  }, [lookup]);

  function pick(a: Adset) {
    setCampaignId(a.campaign.meta_campaign_id);
    setCampaignName(a.campaign.campaign_name);
    setObjective(a.campaign.objective ?? "");
    setAdsetId(a.meta_adset_id);
    setAdsetName(a.adset_name);
    setAudience(a.audience_type ?? "");
  }

  return (
    <form
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await createDeployment({
            creative_id: creativeId,
            meta_campaign_id: campaignId,
            campaign_name: campaignName,
            meta_adset_id: adsetId,
            adset_name: adsetName,
            meta_ad_id: fd.get("meta_ad_id"),
            ad_name: adName,
            start_date: fd.get("start_date"),
            deployment_status: fd.get("deployment_status"),
            audience_type: audience,
            objective,
            placement: fd.get("placement"),
            targeting_notes: fd.get("targeting_notes"),
            test_hypothesis: fd.get("test_hypothesis"),
            notes: fd.get("notes"),
          });
          if (!r.ok) return setError(r.error);
          router.push(`/creatives/${creativeId}?added=${r.data!.number}`);
        });
      }}
    >
      <Card className="space-y-5 p-5 sm:p-6">
        <Field label="Creative" required>
          <Select value={creativeId} onChange={(e) => setCreativeId(e.target.value)} required>
            <option value="">Choose the video…</option>
            {creatives.map((c) => <option key={c.id} value={c.id}>{c.creative_code} — {c.name} ({c.tests} tests)</option>)}
          </Select>
        </Field>

        <div className="rounded-lg bg-plane p-4">
          <Field label="Pick an existing ad set" hint="Fills the campaign and ad set below. Or type new IDs.">
            <Input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Search ad set name or ID" />
          </Field>
          {options.length > 0 && (
            <ul className="mt-2 max-h-44 divide-y divide-line-2 overflow-y-auto rounded-lg border border-line bg-surface">
              {options.map((a) => (
                <li key={a.meta_adset_id}>
                  <button type="button" onClick={() => pick(a)} className="w-full px-3 py-2 text-left text-sm hover:bg-plane">
                    <span className="font-medium">{a.adset_name}</span>
                    <span className="block text-xs text-ink-3">{a.campaign.campaign_name} · ad set {a.meta_adset_id}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Meta Campaign ID" required><Input value={campaignId} onChange={(e) => setCampaignId(e.target.value.trim())} inputMode="numeric" pattern="\d{3,30}" required placeholder="1202…" /></Field>
          <Field label="Campaign name" required><Input value={campaignName} onChange={(e) => setCampaignName(e.target.value)} required /></Field>
          <Field label="Meta Ad Set ID" required><Input value={adsetId} onChange={(e) => setAdsetId(e.target.value.trim())} inputMode="numeric" pattern="\d{3,30}" required /></Field>
          <Field label="Ad set name" required><Input value={adsetName} onChange={(e) => setAdsetName(e.target.value)} required /></Field>
          <Field label="Meta Ad ID" required hint="Ads Manager → ad → ID column"><Input name="meta_ad_id" inputMode="numeric" pattern="\d{3,30}" required /></Field>
          <Field label="Ad name" required hint="Keep the Creative ID at the start so imports match automatically">
            <Input value={adName} onChange={(e) => { setAdName(e.target.value); setAdNameTouched(true); }} required />
          </Field>
          <Field label="Launch date" required><Input type="date" name="start_date" defaultValue={todayIso()} max={todayIso()} required /></Field>
          <Field label="Deployment status" required>
            <Select name="deployment_status" defaultValue="active">
              {DEPLOYMENT_STATUSES.filter((s) => s !== "archived").map((s) => <option key={s} value={s}>{DEPLOYMENT_STATUS_LABELS[s]}</option>)}
            </Select>
          </Field>
        </div>
        {error && <Alert tone="bad">{error}</Alert>}
        <Button size="lg" className="w-full sm:w-auto" disabled={pending}>{pending ? "Saving…" : "Save deployment"}</Button>
      </Card>

      <Card className="space-y-4 p-5">
        <p className="text-sm font-semibold">Optional details</p>
        <Field label="Audience type"><Input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Broad, Retargeting, Lookalike…" /></Field>
        <Field label="Campaign objective"><Input value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="Sales" /></Field>
        <Field label="Placement"><Input name="placement" placeholder="Advantage+, Reels only…" /></Field>
        <Field label="Targeting notes"><Textarea name="targeting_notes" rows={2} /></Field>
        <Field label="Test hypothesis"><Textarea name="test_hypothesis" rows={2} placeholder="Doctor angle beats UGC on broad" /></Field>
        <Field label="Notes"><Textarea name="notes" rows={2} /></Field>
      </Card>
    </form>
  );
}
