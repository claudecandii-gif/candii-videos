import Link from "next/link";
import { LineChart } from "lucide-react";
import { Badge, ButtonLink, Card, EmptyState, Input, PageHeader, Stat, Table, Tabs, Td, Th, Button } from "@/components/ui";
import { DateRangeFilter } from "@/components/date-range-filter";
import { SyncNowButton } from "@/components/meta/sync-button";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { metricsFor, rollup } from "@/lib/data/queries";
import { resolveDateRange } from "@/lib/dates";
import { rowMetrics } from "@/lib/metrics";
import { isMetaConfigured } from "@/lib/meta/client";
import * as f from "@/lib/format";

export const metadata = { title: "Daily Performance" };
const PAGE = 200;

type SP = Record<string, string | undefined>;
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export default async function PerformancePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireMember("viewPerformance");
  const sp = await searchParams;
  const tab = sp.tab === "imports" || sp.tab === "sync" ? sp.tab : "daily";
  const range = resolveDateRange(sp.range ?? "last_7", { from: sp.from, to: sp.to });
  const supabase = await createClient();
  const page = Math.max(0, Number(sp.page ?? 0) || 0);

  return (
    <>
      <PageHeader
        title="Daily Performance"
        subtitle="Meta-reported results per ad per day. This is the raw data every total in the app is calculated from."
        actions={
          <>
            <ButtonLink href="/performance/import" variant="secondary">Import Meta report</ButtonLink>
            <ButtonLink href="/performance/unmatched" variant="secondary">Unmatched ads</ButtonLink>
            {isMetaConfigured() && <SyncNowButton />}
          </>
        }
      />
      <Tabs
        active={tab}
        items={[
          { key: "daily", label: "Daily rows", href: "/performance" },
          { key: "imports", label: "Import log", href: "/performance?tab=imports" },
          { key: "sync", label: "Meta sync log", href: "/performance?tab=sync" },
        ]}
      />
      <div className="mt-5">
        {tab === "daily" && <Daily sp={sp} range={range} page={page} supabase={supabase} />}
        {tab === "imports" && <Imports supabase={supabase} />}
        {tab === "sync" && <SyncLog supabase={supabase} />}
      </div>
    </>
  );
}

async function Daily({ sp, range, page, supabase }: { sp: SP; range: ReturnType<typeof resolveDateRange>; page: number; supabase: Awaited<ReturnType<typeof createClient>> }) {
  let q = supabase
    .from("daily_performance")
    .select("*, ad:ads!inner(meta_ad_id, ad_name, campaign:campaigns(campaign_name), adset:adsets(adset_name), deployments(creative:creatives(id, creative_code)))", { count: "exact" })
    .order("report_date", { ascending: false })
    .order("spend", { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE - 1);
  if (range.from) q = q.gte("report_date", range.from);
  if (range.to) q = q.lte("report_date", range.to);
  if (sp.q) {
    const t = sp.q.replace(/[%,()]/g, " ").trim();
    if (/^\d{3,30}$/.test(t)) q = q.eq("ad.meta_ad_id", t);
    else if (t) q = q.ilike("ad.ad_name", `%${t}%`);
  }
  const [{ data, count, error }, totals] = await Promise.all([q, rollup(supabase, "all", { from: range.from, to: range.to })]);
  if (error) throw new Error(error.message);
  const m = metricsFor(totals, "all");
  type Row = Record<string, unknown> & {
    id: string; report_date: string; source: string;
    ad: { meta_ad_id: string; ad_name: string; campaign: { campaign_name: string } | null; adset: { adset_name: string } | null; deployments: { creative: { id: string; creative_code: string } }[] };
  };
  const rows = (data ?? []) as Row[];
  const pages = Math.ceil((count ?? 0) / PAGE);
  const link = (p: number) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    u.set("page", String(p));
    return `/performance?${u.toString()}`;
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <DateRangeFilter preset={range.preset} from={range.from} to={range.to} />
        <form method="get" className="flex gap-2">
          {sp.range && <input type="hidden" name="range" value={sp.range} />}
          {sp.from && <input type="hidden" name="from" value={sp.from} />}
          {sp.to && <input type="hidden" name="to" value={sp.to} />}
          <Input name="q" defaultValue={sp.q} placeholder="Ad name or Meta Ad ID" className="h-9 w-64" aria-label="Filter ads" />
          <Button variant="secondary" size="sm" className="h-9">Filter</Button>
        </form>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        <Stat label="Spend" value={f.money(m.spend)} />
        <Stat label="Impressions" value={f.compact(m.impressions)} />
        <Stat label="Link clicks" value={f.count(m.linkClicks)} />
        <Stat label="CTR (link)" value={f.pct(m.ctr)} />
        <Stat label="CPM" value={f.money(m.cpm, true)} />
        <Stat label="Purchases" value={f.count(m.purchases)} />
        <Stat label="CPA" value={f.money(m.cpa)} />
        <Stat label="ROAS" value={f.roas(m.roas)} />
      </div>
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<LineChart className="size-8" />} title="No performance data in this period" action={<ButtonLink href="/performance/import">Import a Meta report</ButtonLink>}>
            Import an Ads Manager export, or connect the Meta API in Settings for automatic daily sync.
          </EmptyState>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th><Th>Ad</Th><Th>Creative</Th>
                  <Th align="right">Spend</Th><Th align="right">Impr.</Th><Th align="right">Reach</Th><Th align="right">Freq.</Th>
                  <Th align="right">CPM</Th><Th align="right">Link clicks</Th><Th align="right">CTR</Th><Th align="right">CPC</Th>
                  <Th align="right">LPV</Th><Th align="right">ATC</Th><Th align="right">Checkouts</Th><Th align="right">Purch.</Th>
                  <Th align="right">Value</Th><Th align="right">CPA</Th><Th align="right">ROAS</Th><Th>Source</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const spend = n(r.spend), imp = n(r.impressions), reach = n(r.reach), clicks = n(r.link_clicks), purch = n(r.purchases), value = n(r.purchase_conversion_value);
                  return (
                    <tr key={r.id} className="hover:bg-plane">
                      <Td className="whitespace-nowrap">{f.date(r.report_date)}</Td>
                      <Td><span className="block max-w-60 truncate">{r.ad.ad_name}</span><span className="block max-w-60 truncate text-xs text-ink-3">{r.ad.campaign?.campaign_name ?? "—"} › {r.ad.adset?.adset_name ?? "—"}</span></Td>
                      <Td className="whitespace-nowrap">
                        {r.ad.deployments.length ? r.ad.deployments.map((d) => <Link key={d.creative.id} href={`/creatives/${d.creative.id}`} className="block font-mono text-xs font-semibold text-brand hover:underline">{d.creative.creative_code}</Link>) : <Badge tone="warn">Unmatched</Badge>}
                      </Td>
                      <Td align="right">{f.money(spend, true)}</Td>
                      <Td align="right">{f.count(imp)}</Td>
                      <Td align="right">{f.count(reach)}</Td>
                      <Td align="right">{rowMetrics.frequency(imp, reach)?.toFixed(2) ?? "N/A"}</Td>
                      <Td align="right">{f.money(rowMetrics.cpm(spend, imp), true)}</Td>
                      <Td align="right">{f.count(clicks)}</Td>
                      <Td align="right">{f.pct(rowMetrics.ctr(clicks, imp))}</Td>
                      <Td align="right">{f.money(rowMetrics.cpc(spend, clicks), true)}</Td>
                      <Td align="right">{f.count(n(r.landing_page_views))}</Td>
                      <Td align="right">{f.count(n(r.add_to_carts))}</Td>
                      <Td align="right">{f.count(n(r.checkouts))}</Td>
                      <Td align="right">{f.count(purch)}</Td>
                      <Td align="right">{f.money(value, true)}</Td>
                      <Td align="right">{f.money(rowMetrics.cpa(spend, purch), true)}</Td>
                      <Td align="right">{f.roas(rowMetrics.roas(value, spend))}</Td>
                      <Td><Badge>{r.source === "meta_api" ? "Meta API" : r.source === "csv_import" ? "Import" : "Manual"}</Badge></Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <div className="flex items-center justify-between border-t border-line-2 px-5 py-3 text-sm text-ink-2">
              <span>{count} rows · ratios calculated from each row&apos;s totals · N/A = not reported</span>
              {pages > 1 && (
                <span className="flex gap-2">
                  {page > 0 && <Link className="underline" href={link(page - 1)}>Previous</Link>}
                  <span>Page {page + 1} of {pages}</span>
                  {page < pages - 1 && <Link className="underline" href={link(page + 1)}>Next</Link>}
                </span>
              )}
            </div>
          </>
        )}
      </Card>
    </>
  );
}

async function Imports({ supabase }: { supabase: Awaited<ReturnType<typeof createClient>> }) {
  const { data } = await supabase.from("import_logs").select("*, uploader:profiles(name, email)").order("import_started_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as Record<string, unknown>[];
  return (
    <Card>
      {rows.length === 0 ? (
        <EmptyState title="No imports yet" action={<ButtonLink href="/performance/import">Import a Meta report</ButtonLink>} />
      ) : (
        <Table>
          <thead><tr><Th>When</Th><Th>File</Th><Th>By</Th><Th>Status</Th><Th align="right">Rows</Th><Th align="right">New</Th><Th align="right">Updated</Th><Th align="right">Unchanged</Th><Th align="right">Failed</Th><Th align="right">Matched</Th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const errs = (r.error_details as { row: number; message: string }[]) ?? [];
              const up = r.uploader as { name: string; email: string } | null;
              return (
                <tr key={r.id as string}>
                  <Td className="whitespace-nowrap">{f.dateTime(r.import_started_at as string)}</Td>
                  <Td>
                    <span className="block max-w-64 truncate">{r.file_name as string}</span>
                    {errs.length > 0 && (
                      <details className="text-xs text-bad">
                        <summary className="cursor-pointer">{errs.length} error(s)</summary>
                        <ul className="mt-1 max-h-40 overflow-y-auto">{errs.slice(0, 100).map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}</ul>
                      </details>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap">{up?.name || up?.email || "—"}</Td>
                  <Td><Badge tone={r.status === "completed" ? "good" : r.status === "failed" ? "bad" : "warn"}>{String(r.status).replace(/_/g, " ")}</Badge></Td>
                  <Td align="right">{r.total_rows as number}</Td>
                  <Td align="right">{r.inserted_rows as number}</Td>
                  <Td align="right">{r.updated_rows as number}</Td>
                  <Td align="right">{r.duplicate_rows as number}</Td>
                  <Td align="right">{r.failed_rows as number}</Td>
                  <Td align="right">{r.matched_ads as number}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

async function SyncLog({ supabase }: { supabase: Awaited<ReturnType<typeof createClient>> }) {
  const { data } = await supabase.from("sync_logs").select("*").order("started_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as Record<string, unknown>[];
  return (
    <Card>
      {rows.length === 0 ? (
        <EmptyState title="No Meta syncs have run">{isMetaConfigured() ? "Use Sync now, or wait for the daily scheduled sync." : "The Meta API is not connected. See Settings → Meta integration."}</EmptyState>
      ) : (
        <Table>
          <thead><tr><Th>Started</Th><Th>Type</Th><Th>Status</Th><Th>Dates</Th><Th align="right">Records</Th><Th>Details</Th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id as string}>
                <Td className="whitespace-nowrap">{f.dateTime(r.started_at as string)}</Td>
                <Td>{r.sync_type as string}</Td>
                <Td><Badge tone={r.status === "success" ? "good" : r.status === "running" ? "info" : r.status === "partial" ? "warn" : "bad"}>{r.status as string}</Badge></Td>
                <Td className="whitespace-nowrap">{r.date_from ? `${r.date_from} → ${r.date_to}` : "—"}</Td>
                <Td align="right">{r.records_processed as number}</Td>
                <Td className="max-w-md text-xs text-ink-2">{(r.error_message as string) ?? JSON.stringify(r.details)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
