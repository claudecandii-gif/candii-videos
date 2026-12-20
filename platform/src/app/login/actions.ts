"use server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * May this e-mail address get a brand-new account from a sign-in link?
 * Only when nobody has an account yet (the very first person becomes Admin),
 * or when an Admin has invited this address. Everyone else needs an existing account.
 */
export async function mayCreateAccount(email: string): Promise<boolean> {
  const address = email.trim().toLowerCase();
  if (!address || address.length > 320) return false;
  const admin = createAdminClient();
  const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true });
  if (error) return false;
  if ((count ?? 0) === 0) return true;
  const { data } = await admin.from("invitations").select("email").eq("email", address).maybeSingle();
  return Boolean(data);
}
