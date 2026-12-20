import { CheckCircle2, CircleAlert } from "lucide-react";
import { Alert, Badge, Card, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui";
import { AngleForm, InviteForm, MemberControls, OwnNameForm, PasswordForm, ProductForm, ProductToggle, RemoveAngle, ThresholdsForm } from "@/components/settings-client";
import { SyncNowButton, TestConnectionButton } from "@/components/meta/sync-button";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getLatestSync, getProducts, getTeam, getThresholds } from "@/lib/data/queries";
import { can, ROLE_LABELS, type AppRole } from "@/lib/domain";
import { serverEnv } from "@/lib/env";
import { isMetaConfigured } from "@/lib/meta/client";
import * as f from "@/lib/format";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const profile = await requireMember();
  const sp = await searchParams;
  const admin = profile.role === "admin";
  const supabase = await createClient();
  const [team, products, thresholds, anglesRes, invitesRes, lastSync] = await Promise.all([
    getTeam(),
    getProducts(),
    getThresholds(),
    supabase.from("creative_angles").select("name, is_default").order("sort_order").order("name"),
    admin ? supabase.from("invitations").select("*").is("accepted_at", null).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    can(profile.role, "syncMeta") ? getLatestSync(supabase) : Promise.resolve(null),
  ]);
  const env = serverEnv();
  const metaOk = isMetaConfigured();

  return (
    <>
      <PageHeader title="Settings" subtitle={admin ? "Team, products, thresholds and integrations" : "Your profile"} />
      {sp.welcome && <Alert tone="good" className="mb-6" title="Welcome to Candii Creative Intelligence">If you were invited by e-mail, set a password from your profile e-mail link, or keep using e-mail sign-in links.</Alert>}

      <div className="space-y-6">
        <Card>
          <CardHeader title="Your profile" subtitle={`${profile.email} · ${ROLE_LABELS[profile.role]}`} />
          <div className="space-y-4 p-5">
            <OwnNameForm name={profile.name} />
            <div>
              <p className="mb-2 text-sm font-medium text-ink">Password</p>
              <p className="mb-2 text-xs text-ink-3">Optional. Set one to sign in with your e-mail and a password instead of an e-mail link.</p>
              <PasswordForm />
            </div>
          </div>
        </Card>

        {admin && (
          <Card>
            <CardHeader title="Team & permissions" subtitle="Roles are granted only by invitation. Self sign-ups get no access until you give them a role." />
            <div className="border-b border-line-2 p-5"><InviteForm /></div>
            <Table>
              <thead><tr><Th>Person</Th><Th>Joined</Th><Th>Status</Th><Th>Role</Th></tr></thead>
              <tbody>
                {team.map((t) => (
                  <tr key={t.id}>
                    <Td><span className="block font-medium">{t.name || "—"}</span><span className="text-xs text-ink-3">{t.email}</span></Td>
                    <Td className="whitespace-nowrap">{f.date(t.created_at)}</Td>
                    <Td>{t.active ? (t.role ? <Badge tone="good">Active</Badge> : <Badge tone="warn">No role</Badge>) : <Badge tone="bad">Deactivated</Badge>}</Td>
                    <Td><MemberControls id={t.id} role={t.role as AppRole | null} active={t.active} isSelf={t.id === profile.id} /></Td>
                  </tr>
                ))}
                {(invitesRes.data ?? []).map((i: { email: string; role: AppRole; created_at: string }) => (
                  <tr key={i.email} className="text-ink-2">
                    <Td>{i.email}</Td><Td className="whitespace-nowrap">{f.date(i.created_at)}</Td><Td><Badge tone="info">Invited</Badge></Td><Td>{ROLE_LABELS[i.role]}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="grid gap-4 border-t border-line-2 p-5 text-sm text-ink-2 md:grid-cols-3">
              <div><p className="font-semibold text-ink">Admin / Owner</p><p className="mt-1">Everything: users, settings, integrations, delete/archive, activity logs, exports.</p></div>
              <div><p className="font-semibold text-ink">Ads Manager</p><p className="mt-1">All creatives (status only), deployments, Meta matching, imports, sync, performance, notes and outcomes.</p></div>
              <div><p className="font-semibold text-ink">Creative Team</p><p className="mt-1">Upload videos, edit their own, review statuses, see whether a video was tested. No spend data or ad-account settings.</p></div>
            </div>
          </Card>
        )}

        {can(profile.role, "syncMeta") && (
          <Card>
            <CardHeader
              title="Meta Ads integration"
              subtitle="Official Marketing API · read-only (ads_read) · token stored only in server environment variables"
              action={metaOk ? <Badge tone="info"><CheckCircle2 className="size-3.5" /> Configured</Badge> : <Badge tone="warn"><CircleAlert className="size-3.5" /> Not connected</Badge>}
            />
            <div className="space-y-4 p-5 text-sm">
              {metaOk ? (
                <>
                  <p>Ad account <span className="font-mono">act_{env.metaAdAccountId}</span> · Graph API {env.metaApiVersion} · daily sync at 07:00 IST {env.cronSecret ? "" : <span className="text-warn">(CRON_SECRET is not set, so the scheduled sync is disabled)</span>}</p>
                  <p className="text-ink-2">“Configured” only means the credentials are present. Use <strong>Test connection</strong> to confirm Meta accepts them before relying on the sync.</p>
                  <div className="flex flex-wrap gap-3"><TestConnectionButton /><SyncNowButton label="Sync last 7 days now" /></div>
                  {lastSync && (
                    <p className={lastSync.status === "failed" ? "text-bad" : "text-ink-2"}>
                      Last sync: <strong>{lastSync.status}</strong> · {f.dateTime(lastSync.started_at)} · {lastSync.records_processed} rows{lastSync.error_message ? ` · ${lastSync.error_message}` : ""}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p>The app works fully without the API — use <strong>Import Meta report</strong>. To turn on automatic daily sync, the owner needs to provide:</p>
                  <ol className="list-decimal space-y-1 pl-5 text-ink-2">
                    <li>A Meta Business <strong>system user</strong> with access to the Candii ad account, and a long-lived token with the <span className="font-mono">ads_read</span> permission → <span className="font-mono">META_ACCESS_TOKEN</span></li>
                    <li>The ad account ID (Ads Manager → account dropdown, digits after act_) → <span className="font-mono">META_AD_ACCOUNT_ID</span></li>
                    <li>Optionally the Meta app secret (enables appsecret_proof) → <span className="font-mono">META_APP_SECRET</span></li>
                    <li>A random string for the scheduled job → <span className="font-mono">CRON_SECRET</span></li>
                  </ol>
                  <p className="text-ink-2">Set them in the hosting provider (e.g. Vercel → Project → Settings → Environment Variables) and redeploy. See <span className="font-mono">platform/docs/META_INTEGRATION.md</span>.</p>
                </>
              )}
            </div>
          </Card>
        )}

        <Card>
          <CardHeader title="Performance thresholds" subtitle="Used for labels like Strong Performer and Insufficient Data, so small samples are never called winners" />
          <div className="p-5"><ThresholdsForm values={thresholds} readOnly={!admin} /></div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Products" subtitle="The 3-letter code becomes part of every Creative ID and cannot change once used" />
            <ul className="divide-y divide-line-2">
              {products.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span><span className="font-medium">{p.name}</span> <span className="font-mono text-xs text-ink-3">CND-{p.code}-… · next {String(p.next_number).padStart(3, "0")}</span>{!p.active && <Badge className="ml-2">Hidden</Badge>}</span>
                  {admin && <ProductToggle id={p.id} active={p.active} />}
                </li>
              ))}
            </ul>
            {admin && <div className="border-t border-line-2 p-5"><ProductForm /></div>}
          </Card>
          <Card>
            <CardHeader title="Creative angles" subtitle="Anyone can add an angle; admins can remove unused custom ones" />
            <div className="flex flex-wrap gap-2 p-5">
              {(anglesRes.data ?? []).map((a) => (
                <Badge key={a.name} tone={a.is_default ? "neutral" : "info"} className="text-[13px]">
                  {a.name}
                  {admin && !a.is_default && <RemoveAngle name={a.name} />}
                </Badge>
              ))}
            </div>
            <div className="border-t border-line-2 p-5"><AngleForm /></div>
          </Card>
        </div>
      </div>
    </>
  );
}
