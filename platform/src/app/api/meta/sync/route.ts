import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorise } from "@/lib/auth";
import { isMetaConfigured, MetaClient } from "@/lib/meta/client";
import { runMetaSync } from "@/lib/meta/sync";
import { isIsoDate } from "@/lib/dates";

export const maxDuration = 300;

const body = z.object({
  action: z.enum(["sync", "test", "backfill"]).default("sync"),
  from: z.string().refine(isIsoDate).optional(),
  to: z.string().refine(isIsoDate).optional(),
});

/** "Sync now" / "Test connection" / backfill — signed-in admins and ads managers only. */
export async function POST(request: NextRequest) {
  const { error, profile } = await authorise("syncMeta");
  if (error) return NextResponse.json({ ok: false, error }, { status: 403 });
  if (!isMetaConfigured()) return NextResponse.json({ ok: false, error: "Meta API is not configured. Add META_ACCESS_TOKEN and META_AD_ACCOUNT_ID." }, { status: 400 });
  const parsed = body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  const { action, from, to } = parsed.data;

  if (action === "test") {
    try {
      const acc = await new MetaClient().account();
      return NextResponse.json({ ok: true, account: { name: acc.name, currency: acc.currency, timezone: acc.timezone_name, status: acc.account_status } });
    } catch (e) {
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  if (action === "backfill" && (!from || !to || from > to)) {
    return NextResponse.json({ ok: false, error: "Backfill needs a valid from/to range" }, { status: 400 });
  }
  const result = await runMetaSync({ type: action === "backfill" ? "backfill" : "manual", from, to, triggeredBy: profile.id });
  return NextResponse.json({ ok: result.status !== "failed", ...result }, { status: result.status === "failed" ? 502 : 200 });
}
