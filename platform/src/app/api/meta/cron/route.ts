import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env";
import { isMetaConfigured } from "@/lib/meta/client";
import { runMetaSync } from "@/lib/meta/sync";

export const maxDuration = 300;

/** Daily scheduled sync (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`). */
export async function GET(request: NextRequest) {
  const secret = serverEnv().cronSecret;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const ok = secret.length >= 16 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return NextResponse.json({ ok: false }, { status: 401 });
  if (!isMetaConfigured()) return NextResponse.json({ ok: false, error: "Meta API not configured" }, { status: 200 });
  const result = await runMetaSync({ type: "scheduled", days: 7 });
  return NextResponse.json({ ok: result.status !== "failed", ...result });
}
