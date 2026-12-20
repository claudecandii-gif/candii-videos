import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { can, type AppRole, type Permission } from "./domain";

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: AppRole | null;
  active: boolean;
}

/** The signed-in user's profile (cached per request). */
export const getProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("id, name, email, role, active").eq("id", user.id).maybeSingle();
  return (data as Profile) ?? { id: user.id, name: user.email ?? "", email: user.email ?? "", role: null, active: true };
});

/** For pages: redirects when signed out, or when the role lacks a permission. */
export async function requireMember(permission?: Permission): Promise<Profile & { role: AppRole }> {
  const p = await getProfile();
  if (!p) redirect("/login");
  if (!p.role || !p.active) redirect("/pending");
  if (permission && !can(p.role, permission)) redirect("/?denied=" + permission);
  return p as Profile & { role: AppRole };
}

/** For server actions: returns an error instead of redirecting. */
export async function authorise(permission?: Permission) {
  const p = await getProfile();
  if (!p || !p.role || !p.active) return { error: "You are not signed in or have no access." as const, profile: null };
  if (permission && !can(p.role, permission)) return { error: "You don't have permission to do that." as const, profile: null };
  return { error: null, profile: p as Profile & { role: AppRole } };
}

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
