import { Link2 } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { MapAdControl } from "@/components/import/map-row";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import * as f from "@/lib/format";

export const metadata = { title: "Unmatched ads" };

export default async function UnmatchedPage() {
  await requireMember("manageDeployments");
  const supabase = await createClient();
  const [{ data: ads }, { data: creatives }] = await Promise.all([
    supabase.from("unmatched_ads").select("*").order("spend", { ascending: false }).limit(500),
    supabase.from("creatives").select("id, creative_code, name").neq("status", "archived").order("creative_code").limit(2000),
  ]);
  const byCode = new Map((creatives ?? []).map((c) => [c.creative_code, c.id]));
  const rows = (ads ?? []) as { id: string; meta_ad_id: string; ad_name: string; campaign_name: string | null; adset_name: string | null; spend: number; purchases: number | null; first_report_date: string | null; last_report_date: string | null; code_in_name: string | null; effective_status: string | null }[];
  return (
    <>
      <PageHeader title="Unmatched Meta ads" subtitle="Ads with performance data that are not attached to any creative yet. Once mapped, all past and future data for the ad attaches to that creative." />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<Link2 className="size-8" />} title="Every Meta ad is matched">New ads appear here after an import or sync when their name has no valid Creative ID.</EmptyState>
        ) : (
          <Table>
            <thead><tr><Th>Meta ad</Th><Th>Campaign / ad set</Th><Th>Data</Th><Th align="right">Spend</Th><Th align="right">Purchases</Th><Th>Map to creative</Th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <Td>
                    <span className="block max-w-72 truncate font-medium">{a.ad_name}</span>
                    <span className="font-mono text-xs text-ink-3">{a.meta_ad_id}</span>
                    {a.code_in_name && !byCode.has(a.code_in_name) && <Badge tone="warn" className="ml-2">{a.code_in_name} does not exist</Badge>}
                  </Td>
                  <Td><span className="block max-w-56 truncate">{a.campaign_name ?? "—"}</span><span className="block max-w-56 truncate text-xs text-ink-3">{a.adset_name ?? "—"}</span></Td>
                  <Td className="whitespace-nowrap text-ink-2">{a.first_report_date ? `${f.date(a.first_report_date)} – ${f.date(a.last_report_date)}` : "No rows"}</Td>
                  <Td align="right">{f.money(Number(a.spend))}</Td>
                  <Td align="right">{f.count(a.purchases === null ? null : Number(a.purchases))}</Td>
                  <Td><MapAdControl metaAdId={a.meta_ad_id} creatives={creatives ?? []} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
