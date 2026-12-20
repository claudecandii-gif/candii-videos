import Link from "next/link";
import { AlertTriangle, Clapperboard, FileUp, Hourglass, Plus, Upload } from "lucide-react";
import { Alert, ButtonLink, Card, CardHeader, EmptyState, Stat, Table, Td, Th, cn } from "@/components/ui";
import { CreativeStatusBadge, PerformanceLabelBadge } from "@/components/status";
import { DateRangeFilter } from "@/components/date-range-filter";
import { MetricChart } from "@/components/charts/metric-chart";
import { EntityBars } from "@/components/charts/product-bars";
import { SyncNowButton } from "@/components/meta/sync-button";
import { Thumb } from "@/components/creatives/thumb";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchStats, getLatestSync, getProducts, getThresholds, metricsFor, rollup, signedUrls, type CreativeRow } from "@/lib/data/queries";
import { deriveMetrics, type DerivedMetrics } from "@/lib/metrics";
import { performanceLabel } from "@/lib/labels";
import { resolveDateRange, todayIso, weekStart } from "@/lib/dates";
import { can, productColor } from "@/lib/domain";
import { isMetaConfigured } from "@/lib/meta/client";
import * as f from "@/lib/format";

export const metadata = { title: "Overview" };

const SORTS = {
  roas: { label: "Highest ROAS", key: (m: DerivedMetrics) => m.roas ?? -1, dir: -1 },
  cpa: { label: "Lowest CPA", key: (m: DerivedMetrics) => m.cpa ?? Infinity, dir: 1 },
  ctr: { label: "Highest CTR", key: (m: DerivedMetrics) => m.ctr ?? -1, dir: -1 },
  purchases: { label: "Most purchases", key: (m: DerivedMetrics) => m.purchases ?? -1, dir: -1 },
  spend: { label: "Highest spend", key: (m: DerivedMetrics) => m.spend ?? -1, dir: -1 },
} as const;

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const profile = await requireMember();
  const sp = await searchParams;
  const range = resolveDateRange(sp.range ?? "last_30", { from: sp.from, to: sp.to });
  const sort = (sp.sort && sp.sort in SORTS ? sp.sort : "roas") as keyof typeof SORTS;
  const showPerf = can(profile.role, "viewPerformance");
  const supabase = await createClient();
  const week = weekStart(todayIso());

  const [{ data: creativeRows }, products, thresholds, { count: launchedThisWeek }, { count: activeDeployments }] = await Promise.all([
    supabase.from("creatives").select("id, creative_code, name, product_id, status, angle, thumbnail_storage_path, created_at, received_at").limit(5000),
    getProducts(),
    getThresholds(),
    supabase.from("deployments").select("id", { count: "exact", head: true }).gte("start_date", week),
    supabase.from("deployments").select("id", { count: "exact", head: true }).eq("deployment_status", "active"),
  ]);
  const creatives = (creativeRows ?? []) as Pick<CreativeRow, "id" | "creative_code" | "name" | "product_id" | "status" | "angle" | "thumbnail_storage_path" | "created_at" | "received_at">[];
  const stats = await fetchStats(supabase, creatives.map((c) => c.id));
  const byStatus = (s: string[]) => creatives.filter((c) => s.includes(c.status)).length;
  const neverTested = creatives.filter((c) => (stats.get(c.id)?.deployments_count ?? 0) === 0 && !["failed", "archived"].includes(c.status));
  const liveCreatives = creatives.filter((c) => (stats.get(c.id)?.active_deployments ?? 0) > 0).length;

  const [periodTotals, lifetimeByCreative, periodByCreative, byProduct, byDay, lastSync] = showPerf
    ? await Promise.all([
        rollup(supabase, "all", range),
        rollup(supabase, "creative"),
        rollup(supabase, "creative", range),
        rollup(supabase, "product", range),
        rollup(supabase, "day", range),
        getLatestSync(supabase),
      ])
    : [new Map(), new Map(), new Map(), new Map(), new Map(), null];
  const total = metricsFor(periodTotals, "all");

  const ranked = creatives
    .map((c) => ({ c, m: metricsFor(periodByCreative, c.id), life: metricsFor(lifetimeByCreative, c.id) }))
    .filter((x) => x.m.hasData);
  const top = [...ranked].sort((a, b) => SORTS[sort].dir * (SORTS[sort].key(a.m) - SORTS[sort].key(b.m))).slice(0, 8);
  const weak = ranked
    .map((x) => ({ ...x, label: performanceLabel(x.life, thresholds) }))
    .filter((x) => x.label === "Underperforming" || x.label === "High Spend, Low Return")
    .sort((a, b) => (b.life.spend ?? 0) - (a.life.spend ?? 0))
    .slice(0, 6);
  const thumbs = await signedUrls(supabase, [...top, ...weak].map((x) => x.c.thumbnail_storage_path));
  const productName = new Map(products.map((p) => [p.id, p]));
  const dailySeries = [...byDay.entries()].map(([date, t]) => ({ date, ...deriveMetrics(t) })).sort((a, b) => a.date.localeCompare(b.date));
  const productRows = products.map((p, i) => ({ p, color: productColor(p.code, i), m: metricsFor(byProduct, p.id), count: creatives.filter((c) => c.product_id === p.id).length }));

  const qs = (patch: Record<string, string>) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    Object.entries(patch).forEach(([k, v]) => u.set(k, v));
    return `/?${u.toString()}`;
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Good {greeting()}, {profile.name.split(" ")[0] || "there"}</h1>
          <p className="mt-1 text-sm text-ink-2">The Candii creative ecosystem at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(profile.role, "uploadCreative") && <ButtonLink href="/creatives/new" variant="brand"><Upload className="size-4" /> Upload Creative</ButtonLink>}
          {can(profile.role, "manageDeployments") && <ButtonLink href="/deployments/new" variant="secondary"><Plus className="size-4" /> Add Deployment</ButtonLink>}
          {can(profile.role, "importData") && <ButtonLink href="/performance/import" variant="secondary"><FileUp className="size-4" /> Import Meta Report</ButtonLink>}
          {can(profile.role, "syncMeta") && isMetaConfigured() && <SyncNowButton />}
          <ButtonLink href="/creatives?view=never_tested" variant="secondary"><Hourglass className="size-4" /> Unused Creatives</ButtonLink>
        </div>
      </div>

      {sp.denied && <Alert tone="warn" className="mb-4">Your role does not have access to that page.</Alert>}

      {/* library KPIs (lifetime, not date-filtered) */}
      <section aria-labelledby="lib-h">
        <h2 id="lib-h" className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-3">Creative library · all time</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          <Stat label="Creatives received" value={creatives.length} />
          <Stat label="Approved" value={byStatus(["approved", "ready_for_testing"])} hint="awaiting launch" />
          <Link href="/creatives?view=never_tested" className="block"><Stat label="Never tested" value={neverTested.length} tone={neverTested.length ? "bad" : undefined} hint="no deployment yet" className="h-full hover:border-ink-3" /></Link>
          <Stat label="Live now" value={liveCreatives} hint="creatives with an active ad" />
          <Stat label="Paused" value={byStatus(["paused"])} />
          <Stat label="Winners" value={byStatus(["winner"])} />
          <Stat label="Failed" value={byStatus(["failed", "underperforming"])} hint="failed + underperforming" />
          <Stat label="Active deployments" value={activeDeployments ?? 0} />
        </div>
      </section>

      {/* testing overview */}
      <section className="mt-6" aria-labelledby="test-h">
        <h2 id="test-h" className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-3">Testing pipeline · this week (from {f.date(week)})</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Stat label="New creatives added" value={creatives.filter((c) => c.created_at.slice(0, 10) >= week).length} />
          <Stat label="Deployments launched" value={launchedThisWeek ?? 0} />
          <Stat label="Awaiting testing" value={neverTested.filter((c) => ["approved", "ready_for_testing"].includes(c.status)).length} hint="approved, no deployment" />
          <Stat label="Being tested" value={byStatus(["testing", "live"])} />
          <Stat label="Became winners" value={byStatus(["winner"])} hint="all time" />
          <Stat label="Rejected" value={byStatus(["failed"])} hint="all time" />
        </div>
      </section>

      {showPerf && (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Advertising performance</h2>
              <p className="text-sm text-ink-2">Meta-reported, {range.from ? `${f.date(range.from)} – ${f.date(range.to)}` : "lifetime"}. Includes ads not yet matched to a creative.</p>
            </div>
            <div className="flex items-center gap-3">
              {lastSync && <span className={cn("text-xs", lastSync.status === "failed" ? "text-bad" : "text-ink-3")}>Last Meta sync: {lastSync.status} · {f.dateTime(lastSync.started_at)}</span>}
              <DateRangeFilter preset={range.preset} from={range.from} to={range.to} />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Ad spend" value={f.money(total.spend)} />
            <Stat label="Purchases" value={f.count(total.purchases)} />
            <Stat label="Purchase value" value={f.money(total.purchaseValue)} />
            <Stat label="ROAS" value={f.roas(total.roas)} />
            <Stat label="CPA" value={f.money(total.cpa)} />
            <Stat label="CTR (link)" value={f.pct(total.ctr)} />
            <Stat label="CPC (link)" value={f.money(total.cpc, true)} />
            <Stat label="CPM" value={f.money(total.cpm, true)} />
          </div>

          <div className="mt-6 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader title="Daily trend" subtitle="All ads in the selected period" />
              <div className="p-5"><MetricChart data={dailySeries} /></div>
            </Card>
            <Card>
              <CardHeader title="By product" subtitle="Spend and revenue in the selected period" />
              <div className="space-y-5 p-5">
                <div>
                  <p className="mb-1 text-xs font-medium text-ink-2">Spend</p>
                  <EntityBars rows={productRows.map((r) => ({ name: r.p.name.replace("Candii ", ""), value: r.m.spend, color: r.color }))} format="money" />
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-ink-2">Purchase value</p>
                  <EntityBars rows={productRows.map((r) => ({ name: r.p.name.replace("Candii ", ""), value: r.m.purchaseValue, color: r.color }))} format="money" />
                </div>
                <Table>
                  <thead><tr><Th>Product</Th><Th align="right">Creatives</Th><Th align="right">Purch.</Th><Th align="right">CPA</Th><Th align="right">ROAS</Th></tr></thead>
                  <tbody>
                    {productRows.map((r) => (
                      <tr key={r.p.id}>
                        <Td><span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: r.color }} aria-hidden />{r.p.name}</Td>
                        <Td align="right">{r.count}</Td>
                        <Td align="right">{f.count(r.m.purchases)}</Td>
                        <Td align="right">{f.money(r.m.cpa)}</Td>
                        <Td align="right">{f.roas(r.m.roas)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </Card>
          </div>

          <Card className="mt-6">
            <CardHeader
              title="Top creatives in this period"
              subtitle="Signal label uses lifetime data and your thresholds, so one lucky purchase is never called a winner"
              action={
                <div className="flex flex-wrap gap-1 rounded-lg bg-line-2 p-0.5 text-xs">
                  {Object.entries(SORTS).map(([k, v]) => (
                    <Link key={k} href={qs({ sort: k })} className={cn("rounded-md px-2.5 py-1 font-medium", k === sort ? "bg-surface shadow-sm" : "text-ink-2 hover:text-ink")}>{v.label}</Link>
                  ))}
                </div>
              }
            />
            {top.length === 0 ? (
              <EmptyState icon={<Clapperboard className="size-8" />} title="No creative performance in this period">Import a Meta report or widen the date range.</EmptyState>
            ) : (
              <RankTable rows={top} thumbs={thumbs} products={productName} thresholds={thresholds} />
            )}
          </Card>

          {weak.length > 0 && (
            <Card className="mt-6">
              <CardHeader title={<span className="flex items-center gap-2"><AlertTriangle className="size-4 text-bad" /> Underperforming creatives</span>} subtitle="Enough spend to judge, return below target (lifetime)" action={<ButtonLink href="/reports?tab=underperforming" variant="ghost" size="sm">See report</ButtonLink>} />
              <RankTable rows={weak} thumbs={thumbs} products={productName} thresholds={thresholds} lifetime />
            </Card>
          )}
        </>
      )}

      {!showPerf && neverTested.length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Delivered but not yet tested" />
          <ul className="divide-y divide-line-2">
            {neverTested.slice(0, 10).map((c) => (
              <li key={c.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <Link href={`/creatives/${c.id}`} className="hover:underline"><span className="font-mono text-xs font-semibold text-brand">{c.creative_code}</span> {c.name}</Link>
                <CreativeStatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function RankTable({ rows, thumbs, products, thresholds, lifetime }: {
  rows: { c: { id: string; creative_code: string; name: string; product_id: string; status: CreativeRow["status"]; thumbnail_storage_path: string | null }; m: DerivedMetrics; life: DerivedMetrics }[];
  thumbs: Map<string, string>;
  products: Map<string, { name: string }>;
  thresholds: Awaited<ReturnType<typeof getThresholds>>;
  lifetime?: boolean;
}) {
  return (
    <Table>
      <thead>
        <tr><Th>Creative</Th><Th>Product</Th><Th align="right">Spend</Th><Th align="right">Purchases</Th><Th align="right">CPA</Th><Th align="right">ROAS</Th><Th align="right">CTR</Th><Th>Status</Th><Th>Signal</Th></tr>
      </thead>
      <tbody>
        {rows.map(({ c, m, life }) => {
          const x = lifetime ? life : m;
          return (
            <tr key={c.id} className="hover:bg-plane">
              <Td>
                <Link href={`/creatives/${c.id}`} className="flex items-center gap-3">
                  <Thumb url={c.thumbnail_storage_path ? thumbs.get(c.thumbnail_storage_path) ?? null : null} alt="" className="h-11 w-9 shrink-0 rounded" />
                  <span className="min-w-0"><span className="block font-mono text-xs font-semibold text-brand">{c.creative_code}</span><span className="block max-w-56 truncate hover:underline">{c.name}</span></span>
                </Link>
              </Td>
              <Td className="whitespace-nowrap">{products.get(c.product_id)?.name}</Td>
              <Td align="right">{f.money(x.spend)}</Td>
              <Td align="right">{f.count(x.purchases)}</Td>
              <Td align="right">{f.money(x.cpa)}</Td>
              <Td align="right">{f.roas(x.roas)}</Td>
              <Td align="right">{f.pct(x.ctr)}</Td>
              <Td><CreativeStatusBadge status={c.status} /></Td>
              <Td><PerformanceLabelBadge label={performanceLabel(life, thresholds)} /></Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}
