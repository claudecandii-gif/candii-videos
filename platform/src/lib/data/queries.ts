import "server-only";
import { cache } from "react";
import { createClient } from "../supabase/server";
import { deriveMetrics, EMPTY_TOTALS, normaliseTotals, type DerivedMetrics, type PerformanceTotals } from "../metrics";
import { parseThresholds, type PerformanceThresholds } from "../labels";
import type { CreativeStatus, DeploymentStatus } from "../domain";

export type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface Product {
  id: string;
  name: string;
  code: string;
  description: string | null;
  active: boolean;
  next_number: number;
  sort_order: number;
}

export interface CreativeRow {
  id: string;
  creative_code: string;
  name: string;
  product_id: string;
  parent_creative_id: string | null;
  video_storage_path: string | null;
  video_url: string | null;
  thumbnail_storage_path: string | null;
  original_filename: string;
  duration_seconds: number | null;
  file_size: number | null;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  angle: string | null;
  hook: string | null;
  content_type: string | null;
  creator_name: string | null;
  editor_name: string | null;
  language: string | null;
  campaign_brief: string | null;
  tags: string[];
  notes: string | null;
  status: CreativeStatus;
  uploaded_by: string | null;
  received_at: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface DeploymentStats {
  creative_id: string;
  deployments_count: number;
  ads_count: number;
  campaigns_count: number;
  adsets_count: number;
  active_deployments: number;
  paused_deployments: number;
  first_launch_date: string | null;
  latest_launch_date: string | null;
  days_live: number;
  deployment_days: number;
  last_active_date: string | null;
}

const EMPTY_STATS = (creative_id: string): DeploymentStats => ({
  creative_id, deployments_count: 0, ads_count: 0, campaigns_count: 0, adsets_count: 0, active_deployments: 0,
  paused_deployments: 0, first_launch_date: null, latest_launch_date: null, days_live: 0, deployment_days: 0, last_active_date: null,
});

function normStats(r: Record<string, unknown>): DeploymentStats {
  const n = (k: string) => Number(r[k] ?? 0);
  return {
    creative_id: r.creative_id as string,
    deployments_count: n("deployments_count"),
    ads_count: n("ads_count"),
    campaigns_count: n("campaigns_count"),
    adsets_count: n("adsets_count"),
    active_deployments: n("active_deployments"),
    paused_deployments: n("paused_deployments"),
    first_launch_date: (r.first_launch_date as string) ?? null,
    latest_launch_date: (r.latest_launch_date as string) ?? null,
    days_live: n("days_live"),
    deployment_days: n("deployment_days"),
    last_active_date: (r.last_active_date as string) ?? null,
  };
}

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`Could not load ${what}: ${res.error.message}`);
  return res.data as T;
}

export const getProducts = cache(async (): Promise<Product[]> => {
  const supabase = await createClient();
  return check(await supabase.from("products").select("*").order("sort_order").order("name"), "products") as Product[];
});

export const getAngles = cache(async (): Promise<string[]> => {
  const supabase = await createClient();
  const rows = check(await supabase.from("creative_angles").select("name").order("sort_order").order("name"), "angles") as { name: string }[];
  return rows.map((r) => r.name);
});

export const getThresholds = cache(async (): Promise<PerformanceThresholds> => {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", "performance_thresholds").maybeSingle();
  return parseThresholds(data?.value);
});

export const getTeam = cache(async () => {
  const supabase = await createClient();
  return check(await supabase.from("profiles").select("id, name, email, role, active, created_at").order("created_at"), "team") as {
    id: string; name: string; email: string; role: string | null; active: boolean; created_at: string;
  }[];
});

/** Roll-up of totals keyed by group. Empty for users who cannot see performance. */
export async function rollup(
  supabase: Supabase,
  group: "all" | "creative" | "deployment" | "product" | "angle" | "campaign" | "adset" | "ad" | "day" | "creative_day" | "product_day",
  opts: { from?: string | null; to?: string | null; creativeId?: string | null } = {},
): Promise<Map<string, PerformanceTotals>> {
  const res = await supabase.rpc("performance_rollup", {
    p_group: group,
    p_from: opts.from ?? null,
    p_to: opts.to ?? null,
    p_creative_id: opts.creativeId ?? null,
  });
  const rows = check(res, "performance") as Record<string, unknown>[];
  return new Map(rows.map((r) => [r.group_key as string, normaliseTotals(r)]));
}

export function metricsFor(map: Map<string, PerformanceTotals>, key: string): DerivedMetrics {
  return deriveMetrics(map.get(key) ?? EMPTY_TOTALS);
}

/** Signed URLs (1 hour) for private storage objects; never exposes the bucket. */
export async function signedUrls(supabase: Supabase, paths: (string | null | undefined)[], expires = 3600) {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const out = new Map<string, string>();
  for (let i = 0; i < unique.length; i += 100) {
    const { data } = await supabase.storage.from("creatives").createSignedUrls(unique.slice(i, i + 100), expires);
    data?.forEach((d) => d.signedUrl && d.path && out.set(d.path, d.signedUrl));
  }
  return out;
}

export interface LibraryItem {
  creative: CreativeRow;
  product: Product | undefined;
  stats: DeploymentStats;
  metrics: DerivedMetrics;
  thumbUrl: string | null;
  uploaderName: string | null;
}

export interface LibraryFilters {
  q?: string;
  product?: string;
  angle?: string;
  status?: string;
  uploader?: string;
  from?: string;
  to?: string;
  view?: string; // "never_tested" | "archived" | default
}

/** Creative Library: creatives + lifetime deployment stats + lifetime performance. */
export async function listCreatives(filters: LibraryFilters, limit = 500): Promise<LibraryItem[]> {
  const supabase = await createClient();
  let q = supabase.from("creatives").select("*").order("created_at", { ascending: false }).limit(limit);
  if (filters.q) {
    const term = filters.q.replace(/[%,()]/g, " ").trim();
    if (term) q = q.or(`creative_code.ilike.%${term}%,name.ilike.%${term}%,hook.ilike.%${term}%,creator_name.ilike.%${term}%`);
  }
  if (filters.product) q = q.eq("product_id", filters.product);
  if (filters.angle) q = q.eq("angle", filters.angle);
  if (filters.status) q = q.eq("status", filters.status);
  else if (filters.view !== "archived") q = q.neq("status", "archived");
  if (filters.view === "archived") q = q.eq("status", "archived");
  if (filters.uploader) q = q.eq("uploaded_by", filters.uploader);
  if (filters.from) q = q.gte("received_at", filters.from);
  if (filters.to) q = q.lte("received_at", filters.to);
  const creatives = check(await q, "creatives") as CreativeRow[];
  if (!creatives.length) return [];

  const ids = creatives.map((c) => c.id);
  const [products, statsRows, perf, team] = await Promise.all([
    getProducts(),
    fetchStats(supabase, ids),
    rollup(supabase, "creative"),
    getTeam(),
  ]);
  const thumbs = await signedUrls(supabase, creatives.map((c) => c.thumbnail_storage_path));
  const productById = new Map(products.map((p) => [p.id, p]));
  const names = new Map(team.map((t) => [t.id, t.name || t.email]));

  let items = creatives.map((c) => ({
    creative: c,
    product: productById.get(c.product_id),
    stats: statsRows.get(c.id) ?? EMPTY_STATS(c.id),
    metrics: metricsFor(perf, c.id),
    thumbUrl: c.thumbnail_storage_path ? thumbs.get(c.thumbnail_storage_path) ?? null : null,
    uploaderName: c.uploaded_by ? names.get(c.uploaded_by) ?? null : null,
  }));
  if (filters.view === "never_tested") {
    items = items.filter((i) => i.stats.deployments_count === 0 && !["failed", "archived"].includes(i.creative.status));
  }
  return items;
}

export async function fetchStats(supabase: Supabase, ids: string[]) {
  const map = new Map<string, DeploymentStats>();
  for (let i = 0; i < ids.length; i += 200) {
    const rows = check(await supabase.from("creative_deployment_stats").select("*").in("creative_id", ids.slice(i, i + 200)), "deployment stats") as Record<string, unknown>[];
    rows.forEach((r) => map.set(r.creative_id as string, normStats(r)));
  }
  return map;
}

export interface DeploymentDetail {
  id: string;
  creative_id: string;
  deployment_number: number;
  deployment_status: DeploymentStatus;
  start_date: string;
  end_date: string | null;
  audience_type: string | null;
  objective: string | null;
  placement: string | null;
  targeting_notes: string | null;
  test_hypothesis: string | null;
  notes: string | null;
  match_source: string;
  created_by: string | null;
  created_at: string;
  ad: {
    id: string;
    meta_ad_id: string;
    ad_name: string;
    effective_status: string | null;
    adset: { id: string; meta_adset_id: string; adset_name: string; audience_type: string | null } | null;
    campaign: { id: string; meta_campaign_id: string; campaign_name: string; objective: string | null } | null;
  };
  periods: { id: string; started_on: string; ended_on: string | null; start_reason: string | null; stop_reason: string | null }[];
}

export const DEPLOYMENT_SELECT =
  "*, ad:ads!inner(id, meta_ad_id, ad_name, effective_status, adset:adsets(id, meta_adset_id, adset_name, audience_type), campaign:campaigns(id, meta_campaign_id, campaign_name, objective)), periods:deployment_active_periods(id, started_on, ended_on, start_reason, stop_reason)";

export async function getCreativeDetail(id: string) {
  const supabase = await createClient();
  const { data: creative, error } = await supabase.from("creatives").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!creative) return null;
  const c = creative as CreativeRow;

  const [products, statsMap, deploymentsRes, notesRes, perfByDeployment, lifetime, daily, team, activityRes, variantsRes] = await Promise.all([
    getProducts(),
    fetchStats(supabase, [id]),
    supabase.from("deployments").select(DEPLOYMENT_SELECT).eq("creative_id", id).order("deployment_number"),
    supabase.from("creative_notes").select("*").eq("creative_id", id).order("created_at", { ascending: false }),
    rollup(supabase, "deployment", { creativeId: id }),
    rollup(supabase, "creative", { creativeId: id }),
    rollup(supabase, "creative_day", { creativeId: id }),
    getTeam(),
    supabase.from("activity_log").select("*").eq("creative_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("creatives").select("id, creative_code, name, status, parent_creative_id").or(`parent_creative_id.eq.${id}${c.parent_creative_id ? `,id.eq.${c.parent_creative_id}` : ""}`),
  ]);
  const deployments = (check(deploymentsRes, "deployments") as DeploymentDetail[]).map((d) => ({
    ...d,
    periods: [...d.periods].sort((a, b) => a.started_on.localeCompare(b.started_on)),
  }));
  const dstatsRes = deployments.length
    ? await supabase.from("deployment_stats").select("deployment_id, days_live").in("deployment_id", deployments.map((d) => d.id))
    : { data: [] };
  const depStats = new Map(((dstatsRes.data ?? []) as { deployment_id: string; days_live: number }[]).map((r) => [r.deployment_id, Number(r.days_live)]));
  const urls = await signedUrls(supabase, [c.video_storage_path, c.thumbnail_storage_path], 4 * 3600);
  const names = new Map(team.map((t) => [t.id, t.name || t.email]));
  const dailySeries = [...daily.entries()]
    .map(([key, t]) => ({ date: key.split("|")[1], ...deriveMetrics(t) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    creative: c,
    product: products.find((p) => p.id === c.product_id),
    stats: statsMap.get(id) ?? EMPTY_STATS(id),
    lifetime: metricsFor(lifetime, id),
    deployments: deployments.map((d) => ({ ...d, metrics: metricsFor(perfByDeployment, d.id), daysLive: depStats.get(d.id) ?? 0 })),
    notes: (notesRes.data ?? []) as { id: string; note: string; note_type: string; user_id: string | null; created_at: string; deployment_id: string | null }[],
    names,
    videoUrl: c.video_storage_path ? urls.get(c.video_storage_path) ?? null : null,
    thumbUrl: c.thumbnail_storage_path ? urls.get(c.thumbnail_storage_path) ?? null : null,
    daily: dailySeries,
    activity: (activityRes.data ?? []) as { id: number; action: string; summary: string; actor_id: string | null; created_at: string }[],
    related: (variantsRes.data ?? []) as { id: string; creative_code: string; name: string; status: CreativeStatus; parent_creative_id: string | null }[],
  };
}

export async function getLatestSync(supabase: Supabase) {
  const { data } = await supabase.from("sync_logs").select("*").order("started_at", { ascending: false }).limit(1).maybeSingle();
  return data as { status: string; started_at: string; completed_at: string | null; records_processed: number; error_message: string | null; sync_type: string } | null;
}
