import Link from "next/link";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { CreativeStatusBadge } from "@/components/status";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { CreativeStatus } from "@/lib/domain";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireMember();
  const { q = "" } = await searchParams;
  const term = q.replace(/[%,()]/g, " ").trim().slice(0, 100);
  const supabase = await createClient();
  const isId = /^\d{3,30}$/.test(term);
  const [creatives, campaigns, adsets, ads] = term
    ? await Promise.all([
        supabase.from("creatives").select("id, creative_code, name, status").or(`creative_code.ilike.%${term}%,name.ilike.%${term}%,hook.ilike.%${term}%`).limit(30),
        supabase.from("campaigns").select("id, meta_campaign_id, campaign_name").or(isId ? `meta_campaign_id.eq.${term}` : `campaign_name.ilike.%${term}%`).limit(20),
        supabase.from("adsets").select("id, meta_adset_id, adset_name, campaign_id").or(isId ? `meta_adset_id.eq.${term}` : `adset_name.ilike.%${term}%`).limit(20),
        supabase.from("ads").select("id, meta_ad_id, ad_name, deployments(creative:creatives(id, creative_code))").or(isId ? `meta_ad_id.eq.${term}` : `ad_name.ilike.%${term}%`).limit(30),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const total = (creatives.data?.length ?? 0) + (campaigns.data?.length ?? 0) + (adsets.data?.length ?? 0) + (ads.data?.length ?? 0);

  return (
    <>
      <PageHeader title={term ? `Results for “${term}”` : "Search"} subtitle="Creative IDs, names, campaigns, ad sets and Meta Ad IDs" />
      {total === 0 ? (
        <Card><EmptyState title={term ? "Nothing found" : "Type in the search box above"} /></Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {!!creatives.data?.length && (
            <Card>
              <CardHeader title="Creatives" />
              <ul className="divide-y divide-line-2">
                {creatives.data.map((c) => (
                  <li key={c.id}><Link href={`/creatives/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-plane"><span><span className="font-mono text-xs font-semibold text-brand">{c.creative_code}</span> {c.name}</span><CreativeStatusBadge status={c.status as CreativeStatus} /></Link></li>
                ))}
              </ul>
            </Card>
          )}
          {!!ads.data?.length && (
            <Card>
              <CardHeader title="Meta ads" />
              <ul className="divide-y divide-line-2">
                {(ads.data as unknown as { id: string; meta_ad_id: string; ad_name: string; deployments: { creative: { id: string; creative_code: string } }[] }[]).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0"><span className="block truncate">{a.ad_name}</span><span className="font-mono text-xs text-ink-3">{a.meta_ad_id}</span></span>
                    {a.deployments.length ? a.deployments.map((d) => <Link key={d.creative.id} href={`/creatives/${d.creative.id}`} className="font-mono text-xs font-semibold text-brand hover:underline">{d.creative.creative_code}</Link>) : <Link href="/performance/unmatched" className="text-xs text-warn underline">Unmatched</Link>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {!!campaigns.data?.length && (
            <Card>
              <CardHeader title="Campaigns" />
              <ul className="divide-y divide-line-2">
                {campaigns.data.map((c) => <li key={c.id}><Link href={`/campaigns?c=${c.id}`} className="block px-5 py-3 text-sm hover:bg-plane">{c.campaign_name} <span className="font-mono text-xs text-ink-3">#{c.meta_campaign_id}</span></Link></li>)}
              </ul>
            </Card>
          )}
          {!!adsets.data?.length && (
            <Card>
              <CardHeader title="Ad sets" />
              <ul className="divide-y divide-line-2">
                {adsets.data.map((s) => <li key={s.id}><Link href={`/campaigns?c=${s.campaign_id}`} className="block px-5 py-3 text-sm hover:bg-plane">{s.adset_name} <span className="font-mono text-xs text-ink-3">#{s.meta_adset_id}</span></Link></li>)}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
