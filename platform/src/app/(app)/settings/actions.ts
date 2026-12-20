"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorise, type ActionResult } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { DEFAULT_THRESHOLDS } from "@/lib/labels";

const role = z.enum(["admin", "ads_manager", "creative"]);

export async function inviteUser(input: { email: string; name: string; role: string }): Promise<ActionResult> {
  const { error, profile } = await authorise("manageUsers");
  if (error) return { ok: false, error };
  const parsed = z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().max(120), role }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const v = parsed.data;
  const supabase = await createClient();
  const { data: existing } = await supabase.from("profiles").select("id, role").ilike("email", v.email).maybeSingle();
  if (existing) {
    const { error: e } = await supabase.from("profiles").update({ role: v.role, active: true }).eq("id", existing.id);
    if (e) return { ok: false, error: e.message };
    revalidatePath("/settings");
    return { ok: true, message: "This person already has an account; their role was updated." };
  }
  const { error: invErr } = await supabase.from("invitations").upsert({ email: v.email, role: v.role, name: v.name || null, invited_by: profile.id, accepted_at: null });
  if (invErr) return { ok: false, error: invErr.message };
  try {
    const admin = createAdminClient();
    const { error: mailErr } = await admin.auth.admin.inviteUserByEmail(v.email, {
      redirectTo: `${serverEnv().siteUrl}/auth/finish?next=${encodeURIComponent("/settings?welcome=1")}`,
      data: { name: v.name },
    });
    if (mailErr) return { ok: true, message: `Invitation saved, but the e-mail could not be sent (${mailErr.message}). They can sign up with this address and will get the role automatically.` };
  } catch (e) {
    return { ok: true, message: `Invitation saved. E-mail not sent: ${e instanceof Error ? e.message : e}` };
  }
  revalidatePath("/settings");
  return { ok: true, message: `Invitation e-mailed to ${v.email}` };
}

export async function updateMember(id: string, patch: { role?: string; active?: boolean }): Promise<ActionResult> {
  const { error } = await authorise("manageUsers");
  if (error) return { ok: false, error };
  const update: Record<string, unknown> = {};
  if (patch.role !== undefined) {
    const r = role.safeParse(patch.role);
    if (!r.success) return { ok: false, error: "Unknown role" };
    update.role = r.data;
  }
  if (patch.active !== undefined) update.active = patch.active;
  const supabase = await createClient();
  const { error: e } = await supabase.from("profiles").update(update).eq("id", id);
  if (e) return { ok: false, error: e.message };
  revalidatePath("/settings");
  return { ok: true };
}

export async function updateOwnName(name: string): Promise<ActionResult> {
  const { error, profile } = await authorise();
  if (error) return { ok: false, error };
  const n = name.trim();
  if (!n || n.length > 120) return { ok: false, error: "Enter a name (max 120 characters)" };
  const supabase = await createClient();
  const { error: e } = await supabase.from("profiles").update({ name: n }).eq("id", profile.id);
  if (e) return { ok: false, error: e.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved" };
}

export async function addProduct(input: { name: string; code: string; description?: string }): Promise<ActionResult> {
  const { error } = await authorise("manageSettings");
  if (error) return { ok: false, error };
  const parsed = z.object({
    name: z.string().trim().min(2).max(80),
    code: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Code must be exactly 3 letters, e.g. SLP"),
    description: z.string().trim().max(500).optional(),
  }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const supabase = await createClient();
  const { count } = await supabase.from("products").select("id", { count: "exact", head: true });
  const { error: e } = await supabase.from("products").insert({ ...parsed.data, sort_order: (count ?? 0) + 1 });
  if (e) return { ok: false, error: e.code === "23505" ? "A product with that name or code already exists" : e.message };
  revalidatePath("/settings");
  return { ok: true };
}

export async function setProductActive(id: string, active: boolean): Promise<ActionResult> {
  const { error } = await authorise("manageSettings");
  if (error) return { ok: false, error };
  const supabase = await createClient();
  const { error: e } = await supabase.from("products").update({ active }).eq("id", id);
  if (e) return { ok: false, error: e.message };
  revalidatePath("/settings");
  return { ok: true };
}

export async function addAngle(name: string): Promise<ActionResult> {
  const { error, profile } = await authorise();
  if (error) return { ok: false, error };
  const n = name.trim();
  if (!n || n.length > 60) return { ok: false, error: "Enter an angle name (max 60 characters)" };
  const supabase = await createClient();
  const { error: e } = await supabase.from("creative_angles").insert({ name: n, created_by: profile.id });
  if (e) return { ok: false, error: e.code === "23505" ? "That angle already exists" : e.message };
  revalidatePath("/settings");
  return { ok: true };
}

export async function removeAngle(name: string): Promise<ActionResult> {
  const { error } = await authorise("manageSettings");
  if (error) return { ok: false, error };
  const supabase = await createClient();
  const { count } = await supabase.from("creatives").select("id", { count: "exact", head: true }).eq("angle", name);
  if (count) return { ok: false, error: `${count} creative(s) use this angle; it can't be removed` };
  const { error: e } = await supabase.from("creative_angles").delete().eq("name", name);
  if (e) return { ok: false, error: e.message };
  revalidatePath("/settings");
  return { ok: true };
}

export async function saveThresholds(values: Record<string, number>): Promise<ActionResult> {
  const { error, profile } = await authorise("manageSettings");
  if (error) return { ok: false, error };
  const shape = Object.fromEntries(Object.keys(DEFAULT_THRESHOLDS).map((k) => [k, z.number().min(0).max(10_000_000)]));
  const parsed = z.object(shape).safeParse(values);
  if (!parsed.success) return { ok: false, error: "All thresholds must be positive numbers" };
  const supabase = await createClient();
  const { error: e } = await supabase.from("app_settings").upsert({ key: "performance_thresholds", value: parsed.data, updated_by: profile.id, updated_at: new Date().toISOString() });
  if (e) return { ok: false, error: e.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved" };
}
