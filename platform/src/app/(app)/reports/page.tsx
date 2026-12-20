import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader, Table, Tabs, Td, Th } from "@/components/ui";
import { CreativeStatusBadge, PerformanceLabelBadge } from "@/components/status";
import { EntityBars } from "@/components/charts/product-bars";
import { DateRangeFilter } from "@/components/date-range-filter";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchStats, getProducts, getThresholds, metricsFor, rollup, type CreativeRow, type DeploymentStats } from "@/lib/data/queries";
import { isHighCtrLowConversion, performanceLabel, type PerformanceLabel, type PerformanceThresholds } from "@/lib/labels";
import type { DerivedMetrics } from "@/lib/metrics";
import { resolveDateRange } from "@/lib/dates";
import { productColor } from "@/lib/domain";
import * as f from "@/lib/format";

export const metadata = { title: "Reports & Insights" };

const TABS = [
  { key: "winners", label: "Winners" },
  { key: "underperforming", label: "Underperforming" },
  { key: "ctr", label: "High CTR, low conversion" },
  { key: "relaunch", label: "Relaunch candidates" },
  { key: "angles", label: "Creative angles" },
  { key: "products", label: "Product comparison" },
] as const;

type Item = { c: CreativeRow; m: DerivedMetrics; s: DeploymentStats | undefined; label: PerformanceLabel };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireMember("viewPerformance");
  const sp = await searchParams;
  const tab = (TABS.find((t) => t.key === sp.tab)?.key ?? "winners") as (typeof TABS)[number]["key"];
  const range = resolveDateRange(sp.range ?? "lifetime", { from: sp.from, to: sp.to });
  const supabase = await createClient();
  const [{ data }, thresholds, products, perf] = await Promise.all([
    supabase.from("creatives").select("*").neq("status", "archived").limit(5000),
    getThresholds(),
    getProducts(),
    rollup(supabase, "creative", range),
  ]);
  const creatives = (data ?? []) as CreativeRow[];
  const stats = await fetchStats(supabase, creatives.map((c) => c.id));
  const items: Item[] = creatives.map((c) => {
    const m = metricsFor(perf, c.id);
    return { c, m, s: stats.get(c.id), label: performanceLabel(m, thresholds) };
  });
  const productById = new Map(products.map((p) => [p.id, p]));

  const tabHref = (k: string) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([key, v]) => v && key !== "tab") as [string, string][]);
    u.set("tab", k);
    return `/reports?${u.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Reports & Insights"
        subtitle="Which videos work, which don't, and what to test next. Labels respect minimum spend and purchase thresholds (Settings)."
        actions={<DateRangeFilter preset={range.preset} from={range.from} to={range.to} />}
      />
      <Tabs active={tab} items={TABS.map((t) => ({ key: t.key, label: t.label, href: tabHref(t.key) }))} />
      <div className="mt-5 space-y-6">
        {tab === "winners" && (
          <>
            <ReportTable title="Strong performers" subtitle={`ROAS ≥ ${thresholds.targetRoas}x with ≥ ${f.money(thresholds.winnerMinSpend)} spend and ≥ ${thresholds.winnerMinPurchases} purchases`} items={items.filter((i) => i.label === "Strong Performer").sort(byRoas)} products={productById} />
            <ReportTable title="Promising — needs more spend" subtitle="Above target ROAS but not enough volume yet to call it. Consider scaling." items={items.filter((i) => i.label === "Promising" || (i.label === "Early Testing" && (i.m.roas ?? 0) >= thresholds.targetRoas)).sort(byRoas)} products={productById} />
          </>
        )}
        {tab === "underperforming" && (
          <>
            <ReportTable title="High spend, low return" subtitle={`Spent ≥ ${f.money(thresholds.highSpend)} with ROAS below ${thresholds.breakEvenRoas}x`} items={items.filter((i) => i.label === "High Spend, Low Return").sort(bySpend)} products={productById} />
            <ReportTable title="Underperforming" subtitle="Enough data to judge; ROAS well below target" items={items.filter((i) => i.label === "Underperforming").sort(bySpend)} products={productById} />
            <ReportTable title="Low CTR" subtitle={`Link CTR below ${thresholds.lowCtr}% after ≥ ${f.money(thresholds.minSpendForSignal)} spend — the hook may not be stopping the scroll`} items={items.filter((i) => i.m.ctr !== null && i.m.ctr < thresholds.lowCtr && (i.m.spend ?? 0) >= thresholds.minSpendForSignal).sort(bySpend)} products={productById} />
          </>
        )}
        {tab === "ctr" && (
          <ReportTable
            title="High CTR, low conversion"
            subtitle={`CTR ≥ ${thresholds.highCtr}% and ≥ ${thresholds.minClicksForConversion} clicks, but fewer than ${thresholds.lowConversionRate}% of clicks purchase. Strong hook — check landing page alignment, product explanation, audience fit or checkout.`}
            items={items.filter((i) => isHighCtrLowConversion(i.m, thresholds)).sort(bySpend)}
            products={productById}
            extra="conv"
          />
        )}
        {tab === "relaunch" && (
          <ReportTable
            title="Relaunch candidates"
            subtitle="Performed well (strong or promising) but nothing is live right now"
            items={items.filter((i) => (i.label === "Strong Performer" || i.label === "Promising") && (i.s?.active_deployments ?? 0) === 0).sort(byRoas)}
            products={productById}
            extra="lastActive"
          />
        )}
        {tab === "angles" && <Angles supabase={supabase} range={range} creatives={creatives} thresholds={thresholds} />}
        {tab === "products" && <Products supabase={supabase} range={range} creatives={creatives} stats={stats} products={products} />}
      </div>
    </>
  );
}

const byRoas = (a: Item, b: Item) => (b.m.roas ?? -1) - (a.m.roas ?? -1);
const bySpend = (a: Item, b: Item) => (b.m.spend ?? 0) - (a.m.spend ?? 0);

function ReportTable({ title, subtitle, items, products, extra }: { title: string; subtitle: string; items: Item[]; products: Map<string, { name: string }>; extra?: "conv" | "lastActive" }) {
  return (
    <Card>
      <CardHeader title={`${title} (${items.length})`} subtitle={subtitle} />
      {items.length === 0 ? (
        <EmptyState icon={<Lightbulb className="size-7" />} title="Nothing here right now" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Creative</Th><Th>Product</Th><Th>Angle</Th><Th align="right">Tests</Th><Th align="right">Spend</Th><Th align="right">Purch.</Th><Th align="right">CPA</Th><Th align="right">ROAS</Th><Th align="right">CTR</Th>
              {extra === "conv" && <Th align="right">Click→purchase</Th>}
              {extra === "lastActive" && <Th>Last active</Th>}
              <Th>Status</Th><Th>Signal</Th>
            </tr>
          </thead>
          <tbody>
            {items.map(({ c, m, s, label }) => (
              <tr key={c.id} className="hover:bg-plane">
                <Td><Link href={`/creatives/${c.id}`} className="hover:underline"><span className="block font-mono text-xs font-semibold text-brand">{c.creative_code}</span><span className="block max-w-56 truncate">{c.name}</span></Link></Td>
                <Td className="whitespace-nowrap">{products.get(c.product_id)?.name}</Td>
                <Td className="whitespace-nowrap text-ink-2">{c.angle ?? "—"}</Td>
                <Td align="right">{s?.deployments_count ?? 0}</Td>
                <Td align="right">{f.money(m.spend)}</Td>
                <Td align="right">{f.count(m.purchases)}</Td>
                <Td align="right">{f.money(m.cpa)}</Td>
                <Td align="right">{f.roas(m.roas)}</Td>
                <Td align="right">{f.pct(m.ctr)}</Td>
                {extra === "conv" && <Td align="right">{f.pct(m.conversionRate)}</Td>}
                {extra === "lastActive" && <Td className="whitespace-nowrap">{f.date(s?.last_active_date)}</Td>}
                <Td><CreativeStatusBadge status={c.status} /></Td>
                <Td><PerformanceLabelBadge label={label} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

async function Angles({ supabase, range, creatives, thresholds }: { supabase: Awaited<ReturnType<typeof createClient>>; range: { from: string | null; to: string | null }; creatives: CreativeRow[]; thresholds: PerformanceThresholds }) {
  const byAngle = await rollup(supabase, "angle", range);
  const rows = [...byAngle.keys()]
    .map((angle) => ({ angle, m: metricsFor(byAngle, angle), count: creatives.filter((c) => (c.angle ?? "Unspecified") === angle).length }))
    .sort((a, b) => (b.m.spend ?? 0) - (a.m.spend ?? 0));
  const reliable = rows.filter((r) => (r.m.spend ?? 0) >= thresholds.minSpendForSignal);
  return (
    <Card>
      <CardHeader title="Creative angle analysis" subtitle="All products combined. Each ad's spend counts once per angle. Angles below the minimum spend are listed but not charted." />
      {rows.length === 0 ? (
        <EmptyState title="No performance data yet" />
      ) : (
        <div className="grid gap-6 p-5 lg:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-medium text-ink-2">ROAS by angle (≥ {f.money(thresholds.minSpendForSignal)} spend)</p>
            <EntityBars rows={reliable.map((r) => ({ name: r.angle, value: r.m.roas, color: "#257de0" }))} format="roas" />
          </div>
          <Table>
            <thead><tr><Th>Angle</Th><Th align="right">Creatives</Th><Th align="right">Spend</Th><Th align="right">Purch.</Th><Th align="right">CPA</Th><Th align="right">ROAS</Th><Th align="right">CTR</Th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.angle} className={(r.m.spend ?? 0) < thresholds.minSpendForSignal ? "text-ink-3" : ""}>
                  <Td>{r.angle}</Td><Td align="right">{r.count}</Td><Td align="right">{f.money(r.m.spend)}</Td><Td align="right">{f.count(r.m.purchases)}</Td><Td align="right">{f.money(r.m.cpa)}</Td><Td align="right">{f.roas(r.m.roas)}</Td><Td align="right">{f.pct(r.m.ctr)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  );
}

async function Products({ supabase, range, creatives, stats, products }: { supabase: Awaited<ReturnType<typeof createClient>>; range: { from: string | null; to: string | null }; creatives: CreativeRow[]; stats: Map<string, DeploymentStats>; products: Awaited<ReturnType<typeof getProducts>> }) {
  const byProduct = await rollup(supabase, "product", range);
  const rows = products.map((p, i) => {
    const own = creatives.filter((c) => c.product_id === p.id);
    return { p, color: productColor(p.code, i), m: metricsFor(byProduct, p.id), count: own.length, tested: own.filter((c) => (stats.get(c.id)?.deployments_count ?? 0) > 0).length };
  });
  return (
    <Card>
      <CardHeader title="Product comparison" subtitle="Creative volume and Meta-reported results per product" />
      <div className="grid gap-6 p-5 lg:grid-cols-3">
        <div><p className="mb-1 text-xs font-medium text-ink-2">Spend</p><EntityBars rows={rows.map((r) => ({ name: r.p.name.replace("Candii ", ""), value: r.m.spend, color: r.color }))} format="money" /></div>
        <div><p className="mb-1 text-xs font-medium text-ink-2">Purchases</p><EntityBars rows={rows.map((r) => ({ name: r.p.name.replace("Candii ", ""), value: r.m.purchases, color: r.color }))} format="count" /></div>
        <div><p className="mb-1 text-xs font-medium text-ink-2">ROAS</p><EntityBars rows={rows.map((r) => ({ name: r.p.name.replace("Candii ", ""), value: r.m.roas, color: r.color }))} format="roas" /></div>
      </div>
      <Table>
        <thead><tr><Th>Product</Th><Th align="right">Creatives</Th><Th align="right">Tested</Th><Th align="right">Spend</Th><Th align="right">Purchases</Th><Th align="right">Revenue</Th><Th align="right">CPA</Th><Th align="right">ROAS</Th><Th align="right">CTR</Th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.p.id}>
              <Td><span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: r.color }} aria-hidden />{r.p.name}</Td>
              <Td align="right">{r.count}</Td><Td align="right">{r.tested}</Td><Td align="right">{f.money(r.m.spend)}</Td><Td align="right">{f.count(r.m.purchases)}</Td><Td align="right">{f.money(r.m.purchaseValue)}</Td><Td align="right">{f.money(r.m.cpa)}</Td><Td align="right">{f.roas(r.m.roas)}</Td><Td align="right">{f.pct(r.m.ctr)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
