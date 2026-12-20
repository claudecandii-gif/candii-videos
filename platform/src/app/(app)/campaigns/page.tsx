import Link from "next/link";
import { Megaphone } from "lucide-react";
import { Badge, Card, EmptyState, Input, PageHeader, Button } from "@/components/ui";
import { DateRangeFilter } from "@/components/date-range-filter";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { metricsFor, rollup } from "@/lib/data/queries";
import { resolveDateRange } from "@/lib/dates";
import { can } from "@/lib/domain";
import * as f from "@/lib/format";

export const metadata = { title: "Campaigns & Ad Sets" };

type Ad = { id: string; meta_ad_id: string; ad_name: string; effective_status: string | null; deployments: { creative: { id: string; creative_code: string } }[] };
type Adset = { id: string; meta_adset_id: string; adset_name: string; status: string | null; ads: Ad[] };
type Campaign = { id: string; meta_campaign_id: string; campaign_name: string; objective: string | null; status: string | null; last_synced_at: string | null; adsets: Adset[] };

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const profile = await requireMember();
  const sp = await searchParams;
  const showPerf = can(profile.role, "viewPerformance");
  const range = resolveDateRange(sp.range ?? "lifetime", { from: sp.from, to: sp.to });
  const supabase = await createClient();
  let q = supabase
    .from("campaigns")
    .select("id, meta_campaign_id, campaign_name, objective, status, last_synced_at, adsets(id, meta_adset_id, adset_name, status, ads(id, meta_ad_id, ad_name, effective_status, deployments(creative:creatives(id, creative_code))))")
    .order("first_seen_at", { ascending: false })
    .limit(200);
  if (sp.c) q = q.eq("id", sp.c);
  if (sp.q) q = q.ilike("campaign_name", `%${sp.q.replace(/[%,()]/g, " ")}%`);
  const [{ data, error }, byCampaign, byAdset, byAd] = await Promise.all([
    q,
    showPerf ? rollup(supabase, "campaign", range) : Promise.resolve(new Map()),
    showPerf ? rollup(supabase, "adset", range) : Promise.resolve(new Map()),
    showPerf ? rollup(supabase, "ad", range) : Promise.resolve(new Map()),
  ]);
  if (error) throw new Error(error.message);
  const campaigns = (data ?? []) as unknown as Campaign[];

  const perfCells = (m: ReturnType<typeof metricsFor>) =>
    showPerf ? (
      <span className="flex shrink-0 gap-4 text-right text-xs tabular text-ink-2">
        <span className="w-20">{f.money(m.spend)}</span>
        <span className="w-12">{f.count(m.purchases)}</span>
        <span className="w-12">{f.roas(m.roas)}</span>
      </span>
    ) : null;

  return (
    <>
      <PageHeader
        title="Campaigns & Ad Sets"
        subtitle="Meta structure as recorded from deployments, imports and syncs. Expand a campaign to see its ad sets, ads and the creative in each ad."
        actions={showPerf && <DateRangeFilter preset={range.preset} from={range.from} to={range.to} />}
      />
      <form method="get" className="mb-4 flex gap-2">
        <Input name="q" defaultValue={sp.q} placeholder="Campaign name" className="h-9 max-w-xs" aria-label="Search campaigns" />
        <Button variant="secondary" size="sm" className="h-9">Search</Button>
        {(sp.q || sp.c) && <Link href="/campaigns" className="self-center text-sm text-ink-2 underline">Show all</Link>}
      </form>
      {campaigns.length === 0 ? (
        <Card><EmptyState icon={<Megaphone className="size-8" />} title="No campaigns recorded yet">Campaigns appear when you add a deployment, import a Meta report or sync the Meta API.</EmptyState></Card>
      ) : (
        <div className="space-y-3">
          {showPerf && <p className="flex justify-end gap-4 pr-4 text-right text-[11px] text-ink-3"><span className="w-20">Spend</span><span className="w-12">Purch.</span><span className="w-12">ROAS</span></p>}
          {campaigns.map((c) => (
            <Card key={c.id}>
              <details open={Boolean(sp.c)}>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.campaign_name}</span>
                    <span className="text-xs text-ink-3">#{c.meta_campaign_id} · {c.adsets.length} ad sets · {c.adsets.reduce((s, a) => s + a.ads.length, 0)} ads{c.objective ? ` · ${c.objective}` : ""}</span>
                  </span>
                  {c.status && <Badge tone={c.status === "ACTIVE" ? "good" : "neutral"}>{c.status.toLowerCase().replace(/_/g, " ")}</Badge>}
                  {perfCells(metricsFor(byCampaign, c.id))}
                </summary>
                <ul className="border-t border-line-2">
                  {c.adsets.map((s) => (
                    <li key={s.id} className="border-b border-line-2 last:border-0">
                      <div className="flex flex-wrap items-center gap-3 bg-plane px-4 py-2 pl-8">
                        <span className="min-w-0 flex-1 text-sm"><span className="font-medium">{s.adset_name}</span> <span className="text-xs text-ink-3">#{s.meta_adset_id}</span></span>
                        {perfCells(metricsFor(byAdset, s.id))}
                      </div>
                      <ul>
                        {s.ads.map((a) => (
                          <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-2 pl-12 text-sm">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{a.ad_name}</span>
                              <span className="text-xs text-ink-3">#{a.meta_ad_id}{a.effective_status ? ` · ${a.effective_status.toLowerCase()}` : ""}</span>
                            </span>
                            {a.deployments.length ? a.deployments.map((d) => <Link key={d.creative.id} href={`/creatives/${d.creative.id}`} className="font-mono text-xs font-semibold text-brand hover:underline">{d.creative.creative_code}</Link>) : <Badge tone="warn">Unmatched</Badge>}
                            {perfCells(metricsFor(byAd, a.id))}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </details>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
