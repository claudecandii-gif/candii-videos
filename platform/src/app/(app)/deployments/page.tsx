import Link from "next/link";
import { Rocket } from "lucide-react";
import { ButtonLink, Card, EmptyState, Input, PageHeader, Select, Table, Td, Th, Button } from "@/components/ui";
import { DeploymentStatusBadge } from "@/components/status";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DEPLOYMENT_SELECT, getProducts, rollup, metricsFor, type DeploymentDetail } from "@/lib/data/queries";
import { can, DEPLOYMENT_STATUSES, DEPLOYMENT_STATUS_LABELS } from "@/lib/domain";
import * as f from "@/lib/format";

export const metadata = { title: "Deployment History" };

export default async function DeploymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const profile = await requireMember();
  const sp = await searchParams;
  const supabase = await createClient();
  const showPerf = can(profile.role, "viewPerformance");

  let q = supabase
    .from("deployments")
    .select(`${DEPLOYMENT_SELECT}, creative:creatives!inner(id, creative_code, name, product_id)`)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);
  if (sp.status) q = q.eq("deployment_status", sp.status);
  if (sp.product) q = q.eq("creative.product_id", sp.product);
  if (sp.from) q = q.gte("start_date", sp.from);
  if (sp.to) q = q.lte("start_date", sp.to);
  const [{ data, error }, products, perf] = await Promise.all([q, getProducts(), showPerf ? rollup(supabase, "deployment") : Promise.resolve(new Map())]);
  if (error) throw new Error(error.message);
  type Row = DeploymentDetail & { creative: { id: string; creative_code: string; name: string; product_id: string } };
  let rows = (data ?? []) as Row[];
  if (sp.q) {
    const t = sp.q.toLowerCase();
    rows = rows.filter((r) =>
      [r.creative.creative_code, r.creative.name, r.ad.ad_name, r.ad.meta_ad_id, r.ad.campaign?.campaign_name, r.ad.adset?.adset_name]
        .some((v) => v?.toLowerCase().includes(t)),
    );
  }

  return (
    <>
      <PageHeader
        title="Deployment History"
        subtitle="Every time a creative was used in a Meta ad. One row = one deployment (a test)."
        actions={can(profile.role, "manageDeployments") && <ButtonLink href="/deployments/new">Add deployment</ButtonLink>}
      />
      <form className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-6" method="get">
        <Input name="q" defaultValue={sp.q} placeholder="Creative, campaign, ad set, Ad ID" className="col-span-2" aria-label="Search" />
        <Select name="status" defaultValue={sp.status ?? ""} aria-label="Status">
          <option value="">Any status</option>
          {DEPLOYMENT_STATUSES.map((s) => <option key={s} value={s}>{DEPLOYMENT_STATUS_LABELS[s]}</option>)}
        </Select>
        <Select name="product" defaultValue={sp.product ?? ""} aria-label="Product">
          <option value="">All products</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Input type="date" name="from" defaultValue={sp.from} aria-label="Launched from" />
        <Input type="date" name="to" defaultValue={sp.to} aria-label="Launched to" />
        <div className="col-span-2 flex gap-2 md:col-span-6">
          <Button variant="secondary" size="sm">Apply</Button>
          <span className="ml-auto self-center text-sm text-ink-3">{rows.length} deployments</span>
        </div>
      </form>
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<Rocket className="size-8" />} title="No deployments yet">
            Open a creative and click <strong>Add deployment</strong> when it is launched, or import a Meta report — ads whose names contain a Creative ID are matched automatically.
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Creative</Th>
                <Th>Test</Th>
                <Th>Campaign / ad set</Th>
                <Th>Meta ad</Th>
                <Th>Launched</Th>
                <Th>Ended</Th>
                <Th>Status</Th>
                {showPerf && <><Th align="right">Spend</Th><Th align="right">Purch.</Th><Th align="right">ROAS</Th></>}
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const m = metricsFor(perf, d.id);
                return (
                  <tr key={d.id} className="hover:bg-plane">
                    <Td>
                      <Link href={`/creatives/${d.creative.id}`} className="block">
                        <span className="font-mono text-xs font-semibold text-brand">{d.creative.creative_code}</span>
                        <span className="block max-w-52 truncate">{d.creative.name}</span>
                      </Link>
                    </Td>
                    <Td className="whitespace-nowrap">#{d.deployment_number}</Td>
                    <Td><span className="block max-w-56 truncate">{d.ad.campaign?.campaign_name ?? "—"}</span><span className="block max-w-56 truncate text-xs text-ink-3">{d.ad.adset?.adset_name ?? "—"}</span></Td>
                    <Td><span className="block max-w-56 truncate">{d.ad.ad_name}</span><span className="font-mono text-xs text-ink-3">{d.ad.meta_ad_id}</span></Td>
                    <Td className="whitespace-nowrap">{f.date(d.start_date)}</Td>
                    <Td className="whitespace-nowrap">{d.deployment_status === "active" ? "—" : f.date(d.end_date ?? d.periods.at(-1)?.ended_on)}</Td>
                    <Td><DeploymentStatusBadge status={d.deployment_status} /></Td>
                    {showPerf && <><Td align="right">{f.money(m.spend)}</Td><Td align="right">{f.count(m.purchases)}</Td><Td align="right">{f.roas(m.roas)}</Td></>}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
