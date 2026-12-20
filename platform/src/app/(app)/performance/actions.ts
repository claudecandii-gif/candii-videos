"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorise, type ActionResult } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { extractCreativeCode } from "@/lib/creative-code";
import { isIsoDate } from "@/lib/dates";

const rowSchema = z.object({
  report_date: z.string().refine(isIsoDate),
  meta_ad_id: z.string().regex(/^\d{3,30}$/),
  meta_campaign_id: z.string().regex(/^\d{3,30}$/).nullable(),
  campaign_name: z.string().max(500).nullable(),
  meta_adset_id: z.string().regex(/^\d{3,30}$/).nullable(),
  adset_name: z.string().max(500).nullable(),
  ad_name: z.string().max(500).nullable(),
  effective_status: z.string().max(60).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  spend: z.number().nonnegative(),
  impressions: z.number().int().nonnegative(),
  reach: z.number().int().nonnegative().nullable(),
  frequency: z.number().nonnegative().nullable(),
  link_clicks: z.number().int().nonnegative().nullable(),
  outbound_clicks: z.number().int().nonnegative().nullable(),
  link_ctr: z.number().nonnegative().nullable(),
  outbound_ctr: z.number().nonnegative().nullable(),
  cpc: z.number().nonnegative().nullable(),
  cpm: z.number().nonnegative().nullable(),
  landing_page_views: z.number().int().nonnegative().nullable(),
  add_to_carts: z.number().nonnegative().nullable(),
  checkouts: z.number().nonnegative().nullable(),
  purchases: z.number().nonnegative().nullable(),
  purchase_conversion_value: z.number().nonnegative().nullable(),
  cost_per_purchase: z.number().nonnegative().nullable(),
  purchase_roas: z.number().nonnegative().nullable(),
  extra_metrics: z.record(z.string(), z.string()),
});

export async function startImport(fileName: string, totalRows: number, mapping: Record<string, string>): Promise<ActionResult<{ id: string }>> {
  const { error, profile } = await authorise("importData");
  if (error) return { ok: false, error };
  const supabase = await createClient();
  const { data, error: e } = await supabase
    .from("import_logs")
    .insert({ file_name: fileName.slice(0, 255), total_rows: totalRows, column_mapping: mapping, uploaded_by: profile.id })
    .select("id")
    .single();
  if (e) return { ok: false, error: e.message };
  return { ok: true, data: { id: data.id } };
}

export async function attachImportFile(importId: string, path: string): Promise<ActionResult> {
  const { error } = await authorise("importData");
  if (error) return { ok: false, error };
  if (!path.startsWith(`${importId}/`)) return { ok: false, error: "Bad path" };
  const supabase = await createClient();
  await supabase.from("import_logs").update({ file_storage_path: path }).eq("id", importId);
  return { ok: true };
}

/** Upserts one chunk of validated rows. Idempotent: re-sending a chunk changes nothing. */
export async function importChunk(importId: string, rows: unknown[]): Promise<ActionResult<{ inserted: number; updated: number; unchanged: number }>> {
  const { error } = await authorise("importData");
  if (error) return { ok: false, error };
  if (rows.length > 1000) return { ok: false, error: "Chunk too large" };
  const parsed = z.array(rowSchema).safeParse(rows);
  if (!parsed.success) return { ok: false, error: `Invalid row data: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` };
  const supabase = await createClient();
  const { data, error: e } = await supabase.rpc("upsert_performance_rows", { p_rows: parsed.data, p_source: "csv_import", p_import_id: importId });
  if (e) return { ok: false, error: e.message };
  return { ok: true, data: data as { inserted: number; updated: number; unchanged: number } };
}

export async function finishImport(
  importId: string,
  summary: { inserted: number; updated: number; unchanged: number; failed: number; errors: { row: number; message: string }[]; aborted?: string },
): Promise<ActionResult<{ matched: number }>> {
  const { error } = await authorise("importData");
  if (error) return { ok: false, error };
  const supabase = await createClient();
  let matched = 0;
  if (!summary.aborted) {
    const r = await supabase.rpc("auto_match_ads", { p_source: "ad_name" });
    matched = (r.data as number) ?? 0;
  }
  const ok = summary.inserted + summary.updated + summary.unchanged;
  await supabase
    .from("import_logs")
    .update({
      import_completed_at: new Date().toISOString(),
      successful_rows: ok,
      inserted_rows: summary.inserted,
      updated_rows: summary.updated,
      duplicate_rows: summary.unchanged,
      failed_rows: summary.failed,
      matched_ads: matched,
      status: summary.aborted ? "failed" : summary.failed > 0 ? "completed_with_errors" : "completed",
      error_details: [...(summary.aborted ? [{ row: 0, message: summary.aborted }] : []), ...summary.errors.slice(0, 500)],
    })
    .eq("id", importId);
  revalidatePath("/", "layout");
  return { ok: true, data: { matched } };
}

/** For the preview step: how each ad in the file will be attached to a creative. */
export async function previewAdMatches(ads: { meta_ad_id: string; ad_name: string | null }[]) {
  const { error } = await authorise("importData");
  if (error) return { error, results: [] };
  const supabase = await createClient();
  const ids = [...new Set(ads.map((a) => a.meta_ad_id))].slice(0, 5000);
  const known = new Map<string, { creative_code: string; name: string }[]>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase
      .from("ads")
      .select("meta_ad_id, deployments(creative:creatives(creative_code, name))")
      .in("meta_ad_id", ids.slice(i, i + 200));
    (data as unknown as { meta_ad_id: string; deployments: { creative: { creative_code: string; name: string } }[] }[] | null)?.forEach((a) =>
      known.set(a.meta_ad_id, a.deployments.map((d) => d.creative)),
    );
  }
  const codes = [...new Set(ads.map((a) => extractCreativeCode(a.ad_name)).filter((c): c is string => Boolean(c)))];
  const { data: creatives } = codes.length
    ? await supabase.from("creatives").select("id, creative_code, name").in("creative_code", codes)
    : { data: [] as { id: string; creative_code: string; name: string }[] };
  const byCode = new Map((creatives ?? []).map((c) => [c.creative_code, c]));
  const seen = new Set<string>();
  const results = ads
    .filter((a) => !seen.has(a.meta_ad_id) && seen.add(a.meta_ad_id))
    .map((a) => {
      const existing = known.get(a.meta_ad_id);
      if (existing?.length) return { ...a, status: "linked" as const, creative: existing.map((c) => c.creative_code).join(", ") };
      const code = extractCreativeCode(a.ad_name);
      const c = code ? byCode.get(code) : undefined;
      if (c) return { ...a, status: "by_name" as const, creative: `${c.creative_code} — ${c.name}` };
      return { ...a, status: code ? ("unknown_code" as const) : ("unmatched" as const), creative: code };
    });
  return { error: null, results };
}

export async function mapAdToCreative(metaAdId: string, creativeId: string): Promise<ActionResult> {
  const { error } = await authorise("manageDeployments");
  if (error) return { ok: false, error };
  const supabase = await createClient();
  const { data: ad } = await supabase.from("ads").select("id").eq("meta_ad_id", metaAdId).maybeSingle();
  if (!ad) return { ok: false, error: "That Meta ad has not been imported yet" };
  const { error: e } = await supabase.rpc("map_ad_to_creative", { p_ad_id: ad.id, p_creative_id: creativeId });
  if (e) return { ok: false, error: e.code === "23505" ? "Already mapped to this creative" : e.message };
  revalidatePath("/performance/unmatched");
  revalidatePath(`/creatives/${creativeId}`);
  return { ok: true };
}
