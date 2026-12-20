"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorise, type ActionResult } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CREATIVE_STATUSES, MAX_VIDEO_BYTES, NOTE_TYPES, REVIEW_STATUSES, can, type CreativeStatus } from "@/lib/domain";
import { isIsoDate } from "@/lib/dates";
import { normaliseVideoUrl } from "@/lib/video-links";

const optText = (max = 500) =>
  z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

const metadataSchema = z.object({
  name: z.string().trim().min(1, "Creative name is required").max(200),
  angle: optText(60),
  hook: optText(500),
  content_type: optText(60),
  creator_name: optText(120),
  editor_name: optText(120),
  language: optText(40),
  campaign_brief: optText(2000),
  notes: optText(5000),
  received_at: z.string().refine(isIsoDate, "Invalid date"),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  parent_creative_id: z.string().uuid().optional().nullable().transform((v) => v || null),
});

const createSchema = metadataSchema.extend({
  id: z.string().uuid(),
  product_id: z.string().uuid({ message: "Choose a product" }),
  video_path: z.string(),
  thumbnail_path: z.string().nullable(),
  original_filename: z.string().min(1).max(255),
  file_size: z.number().int().positive().max(MAX_VIDEO_BYTES),
  mime_type: z.string().max(100),
  duration_seconds: z.number().nonnegative().max(36000).nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});

async function ensureAngle(supabase: Awaited<ReturnType<typeof createClient>>, angle: string | null, userId: string) {
  if (!angle) return;
  const { data } = await supabase.from("creative_angles").select("name").eq("name", angle).maybeSingle();
  if (!data) await supabase.from("creative_angles").insert({ name: angle, created_by: userId });
}

/** Called after the browser finished uploading the video to storage. */
export async function createCreative(input: unknown): Promise<ActionResult<{ id: string; code: string }>> {
  const { error, profile } = await authorise("uploadCreative");
  if (error) return { ok: false, error };
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const v = parsed.data;

  // The files must sit in this creative's own folder and actually exist.
  if (!v.video_path.startsWith(`${v.id}/video.`) || (v.thumbnail_path && v.thumbnail_path !== `${v.id}/thumbnail.jpg`)) {
    return { ok: false, error: "Unexpected storage path" };
  }
  const supabase = await createClient();
  const { data: files, error: listErr } = await supabase.storage.from("creatives").list(v.id);
  if (listErr) return { ok: false, error: `Could not verify the upload: ${listErr.message}` };
  const video = files?.find((f) => `${v.id}/${f.name}` === v.video_path);
  if (!video) return { ok: false, error: "The video upload did not complete. Please try again." };
  const thumbOk = v.thumbnail_path ? files?.some((f) => `${v.id}/${f.name}` === v.thumbnail_path) : false;

  await ensureAngle(supabase, v.angle, profile.id);
  const { data, error: insErr } = await supabase
    .from("creatives")
    .insert({
      id: v.id,
      name: v.name,
      product_id: v.product_id,
      parent_creative_id: v.parent_creative_id,
      video_storage_path: v.video_path,
      thumbnail_storage_path: thumbOk ? v.thumbnail_path : null,
      original_filename: v.original_filename,
      file_size: (video.metadata?.size as number | undefined) ?? v.file_size,
      mime_type: v.mime_type,
      duration_seconds: v.duration_seconds,
      width: v.width,
      height: v.height,
      angle: v.angle,
      hook: v.hook,
      content_type: v.content_type,
      creator_name: v.creator_name,
      editor_name: v.editor_name,
      language: v.language,
      campaign_brief: v.campaign_brief,
      notes: v.notes,
      tags: [...new Set(v.tags)],
      received_at: v.received_at,
      uploaded_by: profile.id,
      status: "received",
    })
    .select("id, creative_code")
    .single();
  if (insErr) return { ok: false, error: insErr.message };
  revalidatePath("/creatives");
  revalidatePath("/");
  return { ok: true, data: { id: data.id, code: data.creative_code } };
}

const videoUrlSchema = z.string().max(2000).transform((v, ctx) => {
  const url = normaliseVideoUrl(v);
  if (!url) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Paste a full https:// link to the video" });
  return url ?? "";
});

const createLinkedSchema = metadataSchema.extend({
  id: z.string().uuid(),
  product_id: z.string().uuid({ message: "Choose a product" }),
  video_url: videoUrlSchema,
  thumbnail_path: z.string().nullable(),
  original_filename: z.string().trim().max(255).nullable(),
  file_size: z.number().int().positive().nullable(),
  mime_type: z.string().max(100).nullable(),
  duration_seconds: z.number().nonnegative().max(36000).nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});

/**
 * Creates a creative whose video stays in Google Drive / Canva / elsewhere.
 * Only a small preview image (optional) is stored in the app.
 */
export async function createLinkedCreative(input: unknown): Promise<ActionResult<{ id: string; code: string }>> {
  const { error, profile } = await authorise("uploadCreative");
  if (error) return { ok: false, error };
  const parsed = createLinkedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const v = parsed.data;
  if (v.thumbnail_path && v.thumbnail_path !== `${v.id}/thumbnail.jpg`) return { ok: false, error: "Unexpected storage path" };

  const supabase = await createClient();
  let thumbOk = false;
  if (v.thumbnail_path) {
    const { data: files } = await supabase.storage.from("creatives").list(v.id);
    thumbOk = Boolean(files?.some((f) => `${v.id}/${f.name}` === v.thumbnail_path));
  }
  await ensureAngle(supabase, v.angle, profile.id);
  const { data, error: insErr } = await supabase
    .from("creatives")
    .insert({
      id: v.id,
      name: v.name,
      product_id: v.product_id,
      parent_creative_id: v.parent_creative_id,
      video_url: v.video_url,
      thumbnail_storage_path: thumbOk ? v.thumbnail_path : null,
      original_filename: v.original_filename || "Linked video",
      file_size: v.file_size,
      mime_type: v.mime_type,
      duration_seconds: v.duration_seconds,
      width: v.width,
      height: v.height,
      angle: v.angle,
      hook: v.hook,
      content_type: v.content_type,
      creator_name: v.creator_name,
      editor_name: v.editor_name,
      language: v.language,
      campaign_brief: v.campaign_brief,
      notes: v.notes,
      tags: [...new Set(v.tags)],
      received_at: v.received_at,
      uploaded_by: profile.id,
      status: "received",
    })
    .select("id, creative_code")
    .single();
  if (insErr) return { ok: false, error: insErr.message };
  revalidatePath("/creatives");
  revalidatePath("/");
  return { ok: true, data: { id: data.id, code: data.creative_code } };
}

/** Removes the files of an upload the user abandoned (no creative record points to them). */
export async function discardUpload(id: string): Promise<ActionResult> {
  const { error } = await authorise("uploadCreative");
  if (error) return { ok: false, error };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Invalid id" };
  const supabase = await createClient();
  const { data: exists } = await supabase.from("creatives").select("id").eq("id", id).maybeSingle();
  if (exists) return { ok: false, error: "This upload already belongs to a creative" };
  const { data: files } = await supabase.storage.from("creatives").list(id);
  if (files?.length) await supabase.storage.from("creatives").remove(files.map((f) => `${id}/${f.name}`));
  return { ok: true };
}

export async function updateCreative(id: string, input: unknown): Promise<ActionResult> {
  const { error } = await authorise();
  if (error) return { ok: false, error };
  const parsed = metadataSchema.extend({ video_url: videoUrlSchema.optional() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  await ensureAngle(supabase, parsed.data.angle, auth.user!.id);
  const { video_url, ...rest } = parsed.data;
  const { error: upErr } = await supabase
    .from("creatives")
    .update({ ...rest, ...(video_url ? { video_url } : {}), tags: [...new Set(rest.tags)] })
    .eq("id", id);
  if (upErr) return { ok: false, error: upErr.message };
  revalidatePath(`/creatives/${id}`);
  return { ok: true, message: "Saved" };
}

export async function updateCreativeStatus(id: string, status: string): Promise<ActionResult> {
  const { error, profile } = await authorise();
  if (error) return { ok: false, error };
  if (!CREATIVE_STATUSES.includes(status as CreativeStatus)) return { ok: false, error: "Unknown status" };
  if (!can(profile.role, "setOutcomeStatus") && !REVIEW_STATUSES.includes(status as CreativeStatus)) {
    return { ok: false, error: "The creative team can only set review statuses" };
  }
  const supabase = await createClient();
  const { error: upErr } = await supabase.from("creatives").update({ status }).eq("id", id);
  if (upErr) return { ok: false, error: upErr.message };
  revalidatePath(`/creatives/${id}`);
  revalidatePath("/creatives");
  return { ok: true };
}

export async function addNote(creativeId: string, note: string, noteType: string, deploymentId?: string | null): Promise<ActionResult> {
  const { error, profile } = await authorise();
  if (error) return { ok: false, error };
  const text = note.trim();
  if (!text) return { ok: false, error: "Write a note first" };
  if (text.length > 5000) return { ok: false, error: "Notes are limited to 5,000 characters" };
  if (!(noteType in NOTE_TYPES)) return { ok: false, error: "Unknown note type" };
  const supabase = await createClient();
  const { error: insErr } = await supabase.from("creative_notes").insert({
    creative_id: creativeId,
    note: text,
    note_type: noteType,
    user_id: profile.id,
    deployment_id: deploymentId || null,
  });
  if (insErr) return { ok: false, error: insErr.message };
  revalidatePath(`/creatives/${creativeId}`);
  return { ok: true };
}

/** Fresh signed download URL that forces a download with the original name. */
export async function getDownloadUrl(creativeId: string): Promise<ActionResult<{ url: string }>> {
  const { error } = await authorise();
  if (error) return { ok: false, error };
  const supabase = await createClient();
  const { data: c } = await supabase.from("creatives").select("video_storage_path, video_url, original_filename").eq("id", creativeId).maybeSingle();
  if (!c) return { ok: false, error: "Not found" };
  if (c.video_url) return { ok: true, data: { url: c.video_url } };
  if (!c.video_storage_path) return { ok: false, error: "This creative has no video file" };
  const { data, error: e } = await supabase.storage.from("creatives").createSignedUrl(c.video_storage_path, 600, { download: c.original_filename });
  if (e || !data) return { ok: false, error: e?.message ?? "Could not create link" };
  return { ok: true, data: { url: data.signedUrl } };
}
