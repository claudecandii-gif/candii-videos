import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["email", "magiclink", "signup", "invite", "recovery", "email_change"];

/**
 * E-mail links (sign-in, first sign-up, invitation) land here with a one-time token hash.
 * Unlike the ?code= flow, this works when the e-mail is opened on another device or browser.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = url.searchParams.get("next") ?? "/";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  if (!tokenHash || !type || !TYPES.includes(type)) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("This sign-in link is incomplete. Request a new one."), url.origin));
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("This sign-in link has expired or was already used. Request a new one."), url.origin));
  }
  return NextResponse.redirect(new URL(safeNext, url.origin));
}
