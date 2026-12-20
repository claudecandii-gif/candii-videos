import "server-only";
import { createAdminClient } from "../supabase/admin";
import { addDays, todayIso } from "../dates";
import { MetaApiError, MetaClient } from "./client";
import { insightToRow } from "./transform";

export interface SyncOptions {
  type: "scheduled" | "manual" | "backfill" | "test";
  days?: number; // how many days back (default 7 — Meta revises recent attribution)
  from?: string;
  to?: string;
  triggeredBy?: string | null;
}

/**
 * Pulls campaigns, ad sets, ads and daily ad-level insights from Meta and
 * stores them with the same upsert the CSV import uses (no duplicates).
 * Then matches new ads by Creative ID and mirrors Meta delivery status onto
 * deployments (pause/resume = active periods of the same deployment).
 */
export async function runMetaSync(opts: SyncOptions) {
  const db = createAdminClient();
  const to = opts.to ?? todayIso();
  const from = opts.from ?? addDays(to, -((opts.days ?? 7) - 1));
  const { data: log } = await db
    .from("sync_logs")
    .insert({ provider: "meta", sync_type: opts.type, triggered_by: opts.triggeredBy ?? null, date_from: from, date_to: to })
    .select("id")
    .single();
  const details: Record<string, unknown> = {};
  let processed = 0;

  const finish = async (status: "success" | "partial" | "failed", error?: string) => {
    await db
      .from("sync_logs")
      .update({ status, completed_at: new Date().toISOString(), records_processed: processed, details, error_message: error ?? null })
      .eq("id", log!.id);
    return { status, processed, details, error };
  };

  try {
    const meta = new MetaClient();
    const now = new Date().toISOString();

    // 1. structure
    const [campaigns, adsets, ads] = await Promise.all([meta.campaigns(), meta.adsets(), meta.ads()]);
    const campRows = campaigns.map((c) => ({ meta_campaign_id: c.id, campaign_name: c.name, objective: c.objective ?? null, status: c.effective_status ?? c.status ?? null, last_synced_at: now }));
    for (let i = 0; i < campRows.length; i += 500) {
      const { error } = await db.from("campaigns").upsert(campRows.slice(i, i + 500), { onConflict: "meta_campaign_id" });
      if (error) throw new Error(`campaigns: ${error.message}`);
    }
    const { data: campIds } = await db.from("campaigns").select("id, meta_campaign_id");
    const campMap = new Map((campIds ?? []).map((c) => [c.meta_campaign_id, c.id]));
    const setRows = adsets.filter((s) => campMap.has(s.campaign_id)).map((s) => ({ meta_adset_id: s.id, campaign_id: campMap.get(s.campaign_id), adset_name: s.name, status: s.effective_status ?? s.status ?? null, last_synced_at: now }));
    for (let i = 0; i < setRows.length; i += 500) {
      const { error } = await db.from("adsets").upsert(setRows.slice(i, i + 500), { onConflict: "meta_adset_id" });
      if (error) throw new Error(`adsets: ${error.message}`);
    }
    const { data: setIds } = await db.from("adsets").select("id, meta_adset_id");
    const setMap = new Map((setIds ?? []).map((s) => [s.meta_adset_id, s.id]));
    const adRows = ads.map((a) => ({ meta_ad_id: a.id, ad_name: a.name, adset_id: setMap.get(a.adset_id) ?? null, campaign_id: campMap.get(a.campaign_id) ?? null, meta_status: a.status ?? null, effective_status: a.effective_status ?? null, last_synced_at: now }));
    for (let i = 0; i < adRows.length; i += 500) {
      const { error } = await db.from("ads").upsert(adRows.slice(i, i + 500), { onConflict: "meta_ad_id" });
      if (error) throw new Error(`ads: ${error.message}`);
    }
    details.campaigns = campRows.length;
    details.adsets = setRows.length;
    details.ads = adRows.length;

    // 2. daily insights
    const insights = await meta.insights(from, to);
    const rows = insights.map(insightToRow);
    const counts = { inserted: 0, updated: 0, unchanged: 0 };
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await db.rpc("upsert_performance_rows", { p_rows: rows.slice(i, i + 500), p_source: "meta_api" });
      if (error) throw new Error(`performance: ${error.message}`);
      const r = data as typeof counts;
      counts.inserted += r.inserted;
      counts.updated += r.updated;
      counts.unchanged += r.unchanged;
    }
    processed = rows.length;
    details.performance = counts;

    // 3. match ads by Creative ID in their name
    const { data: matched } = await db.rpc("auto_match_ads", { p_source: "meta_sync" });
    details.matched = matched;

    // 4. mirror delivery status onto deployments
    const { data: deps } = await db
      .from("deployments")
      .select("id, deployment_status, start_date, ad:ads!inner(effective_status)")
      .in("deployment_status", ["active", "paused", "scheduled"]);
    let statusChanges = 0;
    for (const d of (deps ?? []) as unknown as { id: string; deployment_status: string; start_date: string; ad: { effective_status: string | null } }[]) {
      const live = d.ad.effective_status === "ACTIVE";
      const target = live && d.deployment_status !== "active" ? "active" : !live && d.ad.effective_status && d.deployment_status === "active" ? "paused" : null;
      if (!target) continue;
      const date = to < d.start_date ? d.start_date : to;
      const { error } = await db.rpc("change_deployment_status", { p_deployment_id: d.id, p_status: target, p_date: date, p_reason: `Meta delivery: ${d.ad.effective_status}` });
      if (!error) statusChanges++;
    }
    details.status_changes = statusChanges;
    return finish("success");
  } catch (e) {
    const msg = e instanceof MetaApiError && e.kind === "auth"
      ? `${e.message} — the access token is invalid or expired. Generate a new system-user token and update META_ACCESS_TOKEN.`
      : e instanceof Error ? e.message : String(e);
    return finish(processed > 0 ? "partial" : "failed", msg);
  }
}
