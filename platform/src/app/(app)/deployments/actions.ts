"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorise, type ActionResult } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DEPLOYMENT_STATUSES } from "@/lib/domain";
import { isIsoDate, todayIso } from "@/lib/dates";

const metaId = (label: string) => z.string().trim().regex(/^\d{3,30}$/, `${label} must be the numeric ID from Meta Ads Manager`);
const opt = (max = 1000) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);

const schema = z.object({
  creative_id: z.string().uuid("Choose a creative"),
  meta_campaign_id: metaId("Campaign ID"),
  campaign_name: z.string().trim().min(1, "Campaign name is required").max(300),
  meta_adset_id: metaId("Ad set ID"),
  adset_name: z.string().trim().min(1, "Ad set name is required").max(300),
  meta_ad_id: metaId("Ad ID"),
  ad_name: z.string().trim().min(1, "Ad name is required").max(300),
  start_date: z.string().refine(isIsoDate, "Launch date is required"),
  deployment_status: z.enum(DEPLOYMENT_STATUSES),
  audience_type: opt(120),
  objective: opt(120),
  placement: opt(200),
  targeting_notes: opt(),
  test_hypothesis: opt(),
  notes: opt(5000),
});

export async function createDeployment(input: unknown): Promise<ActionResult<{ id: string; number: number }>> {
  const { error } = await authorise("manageDeployments");
  if (error) return { ok: false, error };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const v = parsed.data;
  if (v.start_date > todayIso() && v.deployment_status === "active") {
    return { ok: false, error: "An active ad cannot launch in the future. Use status Scheduled." };
  }
  const supabase = await createClient();

  // Campaign → ad set → ad, keyed by Meta's own IDs (re-used if they already exist).
  const camp = await supabase
    .from("campaigns")
    .upsert({ meta_campaign_id: v.meta_campaign_id, campaign_name: v.campaign_name, objective: v.objective }, { onConflict: "meta_campaign_id" })
    .select("id")
    .single();
  if (camp.error) return { ok: false, error: camp.error.message };

  const existingSet = await supabase.from("adsets").select("id, campaign_id").eq("meta_adset_id", v.meta_adset_id).maybeSingle();
  if (existingSet.data && existingSet.data.campaign_id !== camp.data.id) {
    return { ok: false, error: "This Ad set ID already belongs to a different campaign. Check the IDs." };
  }
  const set = await supabase
    .from("adsets")
    .upsert({ meta_adset_id: v.meta_adset_id, campaign_id: camp.data.id, adset_name: v.adset_name, audience_type: v.audience_type, targeting_notes: v.targeting_notes }, { onConflict: "meta_adset_id" })
    .select("id")
    .single();
  if (set.error) return { ok: false, error: set.error.message };

  const existingAd = await supabase.from("ads").select("id, adset_id").eq("meta_ad_id", v.meta_ad_id).maybeSingle();
  if (existingAd.data?.adset_id && existingAd.data.adset_id !== set.data.id) {
    return { ok: false, error: "This Ad ID already belongs to a different ad set. Check the IDs." };
  }
  const ad = await supabase
    .from("ads")
    .upsert({ meta_ad_id: v.meta_ad_id, adset_id: set.data.id, ad_name: v.ad_name }, { onConflict: "meta_ad_id" })
    .select("id")
    .single();
  if (ad.error) return { ok: false, error: ad.error.message };

  const dep = await supabase
    .from("deployments")
    .insert({
      creative_id: v.creative_id,
      ad_id: ad.data.id,
      start_date: v.start_date,
      deployment_status: v.deployment_status,
      audience_type: v.audience_type,
      objective: v.objective,
      placement: v.placement,
      targeting_notes: v.targeting_notes,
      test_hypothesis: v.test_hypothesis,
      notes: v.notes,
      match_source: "manual",
    })
    .select("id, deployment_number")
    .single();
  if (dep.error) {
    if (dep.error.code === "23505") return { ok: false, error: "This creative is already registered on that Meta ad. Pause/resume it instead of adding it again." };
    return { ok: false, error: dep.error.message };
  }
  revalidatePath(`/creatives/${v.creative_id}`);
  revalidatePath("/deployments");
  revalidatePath("/creatives");
  return { ok: true, data: { id: dep.data.id, number: dep.data.deployment_number } };
}

export async function changeDeploymentStatus(id: string, status: string, date: string, reason?: string): Promise<ActionResult> {
  const { error } = await authorise("manageDeployments");
  if (error) return { ok: false, error };
  if (!DEPLOYMENT_STATUSES.includes(status as (typeof DEPLOYMENT_STATUSES)[number])) return { ok: false, error: "Unknown status" };
  if (!isIsoDate(date)) return { ok: false, error: "Choose a date" };
  if (date > todayIso()) return { ok: false, error: "The date cannot be in the future" };
  const supabase = await createClient();
  const { data, error: e } = await supabase.rpc("change_deployment_status", {
    p_deployment_id: id,
    p_status: status,
    p_date: date,
    p_reason: reason?.trim() || null,
  });
  if (e) return { ok: false, error: e.message };
  revalidatePath(`/creatives/${(data as { creative_id: string }).creative_id}`);
  revalidatePath("/deployments");
  return { ok: true };
}

const editSchema = z.object({
  audience_type: opt(120),
  objective: opt(120),
  placement: opt(200),
  targeting_notes: opt(),
  test_hypothesis: opt(),
  notes: opt(5000),
});

export async function updateDeployment(id: string, input: unknown): Promise<ActionResult> {
  const { error } = await authorise("manageDeployments");
  if (error) return { ok: false, error };
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const supabase = await createClient();
  const { data, error: e } = await supabase.from("deployments").update(parsed.data).eq("id", id).select("creative_id").single();
  if (e) return { ok: false, error: e.message };
  revalidatePath(`/creatives/${data.creative_id}`);
  return { ok: true };
}

/** Lookup for the deployment form: existing campaigns/ad sets to pick from. */
export async function findAdsets(term: string) {
  const { error } = await authorise("manageDeployments");
  if (error) return [];
  const supabase = await createClient();
  const t = term.replace(/[%,()]/g, " ").trim();
  let q = supabase
    .from("adsets")
    .select("meta_adset_id, adset_name, audience_type, campaign:campaigns!inner(meta_campaign_id, campaign_name, objective)")
    .order("last_synced_at", { ascending: false, nullsFirst: false })
    .limit(20);
  if (t) q = q.or(`adset_name.ilike.%${t}%,meta_adset_id.ilike.%${t}%`);
  const { data } = await q;
  return (data ?? []) as unknown as {
    meta_adset_id: string;
    adset_name: string;
    audience_type: string | null;
    campaign: { meta_campaign_id: string; campaign_name: string; objective: string | null };
  }[];
}
