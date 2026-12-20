import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, GitBranch, Plus } from "lucide-react";
import { Badge, ButtonLink, Card, CardHeader, EmptyState, Stat } from "@/components/ui";
import { CreativeStatusBadge, DeploymentStatusBadge, PerformanceLabelBadge } from "@/components/status";
import { MetricChart } from "@/components/charts/metric-chart";
import { DownloadButton, EditCreativeDialog, NoteForm, StatusChanger } from "@/components/creatives/detail-client";
import { DeploymentStatusControl } from "@/components/deployments/status-control";
import { requireMember } from "@/lib/auth";
import { getAngles, getCreativeDetail, getThresholds } from "@/lib/data/queries";
import { createClient } from "@/lib/supabase/server";
import { can, NOTE_TYPES, type NoteType } from "@/lib/domain";
import { isHighCtrLowConversion, performanceLabel } from "@/lib/labels";
import { suggestedAdName } from "@/lib/creative-code";
import * as f from "@/lib/format";
import { embedUrlFor, SOURCE_LABELS, videoSource } from "@/lib/video-links";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("creatives").select("creative_code, name").eq("id", id).maybeSingle();
  return { title: data ? `${data.creative_code} — ${data.name}` : "Creative" };
}

export default async function CreativeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireMember();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await getCreativeDetail(id);
  if (!detail) notFound();
  const { creative: c, product, stats, lifetime: m, deployments, notes, names, videoUrl, thumbUrl, daily, activity, related } = detail;
  const showPerf = can(profile.role, "viewPerformance");
  const manage = can(profile.role, "manageDeployments");
  const [thresholds, angles, parents] = await Promise.all([
    getThresholds(),
    getAngles(),
    (await createClient()).from("creatives").select("id, creative_code, name").order("creative_code").limit(1000),
  ]);
  const label = performanceLabel(m, thresholds);
  const canEdit = profile.role === "admin" || (profile.role === "creative" && c.uploaded_by === profile.id);
  const parent = related.find((r) => r.id === c.parent_creative_id);
  const variants = related.filter((r) => r.parent_creative_id === c.id);

  return (
    <>
      <Link href="/creatives" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Creative Library
      </Link>

      {/* hero */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          {c.video_url ? (
            embedUrlFor(c.video_url) ? (
              <iframe
                src={embedUrlFor(c.video_url)!}
                title={`${c.creative_code} video`}
                allow="autoplay; fullscreen"
                allowFullScreen
                referrerPolicy="no-referrer"
                className="aspect-[4/5] max-h-[60vh] w-full border-0 bg-ink lg:max-h-none"
              />
            ) : (
              <a href={c.video_url} target="_blank" rel="noopener noreferrer" className="group relative grid aspect-[4/5] max-h-[60vh] w-full place-items-center overflow-hidden bg-ink lg:max-h-none">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {thumbUrl && <img src={thumbUrl} alt="" className="absolute inset-0 size-full object-contain opacity-70" />}
                <span className="relative inline-flex items-center gap-2 rounded-lg bg-surface px-4 py-2 text-sm font-medium text-ink shadow group-hover:underline">
                  <ExternalLink className="size-4" /> Open video
                </span>
              </a>
            )
          ) : videoUrl ? (
            <video src={videoUrl} poster={thumbUrl ?? undefined} controls playsInline preload="metadata" className="aspect-[4/5] max-h-[60vh] w-full bg-ink object-contain lg:max-h-none" />
          ) : (
            <div className="grid aspect-[4/5] place-items-center bg-line-2 text-sm text-ink-3">Video unavailable</div>
          )}
          <div className="flex flex-wrap items-center gap-2 p-3 text-xs text-ink-3">
            {c.video_url ? (
              <a href={c.video_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink-2 underline-offset-2 hover:underline">
                Linked from {SOURCE_LABELS[videoSource(c.video_url)]} <ExternalLink className="size-3" />
              </a>
            ) : (
              <span className="truncate">{c.original_filename}</span>
            )}
            {c.file_size !== null && <span>· {f.fileSize(c.file_size)}</span>}
            {c.duration_seconds !== null && <span>· {f.duration(c.duration_seconds)}</span>}
            {c.width && <span>· {c.width}×{c.height}</span>}
          </div>
        </Card>

        <div className="min-w-0 space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-brand">{c.creative_code}</span>
              <CreativeStatusBadge status={c.status} />
              {showPerf && <PerformanceLabelBadge label={label} />}
              {showPerf && isHighCtrLowConversion(m, thresholds) && <Badge tone="warn">High CTR, low conversion</Badge>}
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">{c.name}</h1>
            <p className="mt-1 text-sm text-ink-2">
              {product?.name} · {c.angle ?? "No angle"} · received {f.date(c.received_at)} · uploaded by {(c.uploaded_by && names.get(c.uploaded_by)) || "—"} on {f.dateTime(c.created_at)}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <StatusChanger id={c.id} status={c.status} canOutcome={can(profile.role, "setOutcomeStatus")} />
              {manage && (
                <ButtonLink href={`/deployments/new?creative=${c.id}`} size="sm"><Plus className="size-4" /> Add deployment</ButtonLink>
              )}
              {c.video_url ? (
                <a href={c.video_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-plane">
                  <ExternalLink className="size-4" /> Open in {SOURCE_LABELS[videoSource(c.video_url)]}
                </a>
              ) : (
                <DownloadButton id={c.id} />
              )}
              {canEdit && <EditCreativeDialog creative={c} angles={angles} parents={parents.data ?? []} />}
            </div>
          </div>

          {/* usage counts: visible to everyone */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Times tested" value={stats.deployments_count} hint={`${stats.active_deployments} live now`} />
            <Stat label="Campaigns used" value={stats.campaigns_count} />
            <Stat label="Ad sets used" value={stats.adsets_count} hint={`${stats.ads_count} Meta ads`} />
            <Stat label="Days live" value={stats.days_live} hint={stats.deployment_days !== stats.days_live ? `${stats.deployment_days} deployment-days` : undefined} />
          </div>
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div><dt className="text-xs text-ink-3">First launch</dt><dd className="font-medium">{f.date(stats.first_launch_date)}</dd></div>
            <div><dt className="text-xs text-ink-3">Most recent launch</dt><dd className="font-medium">{f.date(stats.latest_launch_date)}</dd></div>
            <div><dt className="text-xs text-ink-3">Last active</dt><dd className="font-medium">{stats.active_deployments > 0 ? "Live today" : f.date(stats.last_active_date)}</dd></div>
          </dl>

          {(c.hook || c.notes || c.tags.length > 0 || c.creator_name || c.editor_name || c.language || c.content_type || c.campaign_brief || parent || variants.length > 0) && (
            <Card className="p-4">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                {c.hook && <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Hook</dt><dd>{c.hook}</dd></div>}
                {c.content_type && <div><dt className="text-xs text-ink-3">Content type</dt><dd>{c.content_type}</dd></div>}
                {c.language && <div><dt className="text-xs text-ink-3">Language</dt><dd>{c.language}</dd></div>}
                {c.creator_name && <div><dt className="text-xs text-ink-3">Creator</dt><dd>{c.creator_name}</dd></div>}
                {c.editor_name && <div><dt className="text-xs text-ink-3">Editor</dt><dd>{c.editor_name}</dd></div>}
                {c.campaign_brief && <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Brief / reference</dt><dd className="whitespace-pre-wrap">{c.campaign_brief}</dd></div>}
                {c.notes && <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Creative notes</dt><dd className="whitespace-pre-wrap">{c.notes}</dd></div>}
                {c.tags.length > 0 && <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Tags</dt><dd className="mt-1 flex flex-wrap gap-1">{c.tags.map((t) => <Badge key={t}>{t}</Badge>)}</dd></div>}
                {(parent || variants.length > 0) && (
                  <div className="sm:col-span-2">
                    <dt className="flex items-center gap-1 text-xs text-ink-3"><GitBranch className="size-3.5" /> Versions</dt>
                    <dd className="mt-1 space-y-1">
                      {parent && <p>Edited from <Link className="font-mono text-brand hover:underline" href={`/creatives/${parent.id}`}>{parent.creative_code}</Link> {parent.name}</p>}
                      {variants.map((v) => <p key={v.id}>Variant <Link className="font-mono text-brand hover:underline" href={`/creatives/${v.id}`}>{v.creative_code}</Link> {v.name}</p>)}
                    </dd>
                  </div>
                )}
              </dl>
            </Card>
          )}
        </div>
      </div>

      {/* lifetime performance */}
      {showPerf && (
        <Card className="mt-6">
          <CardHeader title="Lifetime performance" subtitle="All deployments combined · Meta-reported · ratios calculated from totals" />
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Amount spent" value={f.money(m.spend)} />
            <Stat label="Purchases" value={f.count(m.purchases)} />
            <Stat label="Purchase value" value={f.money(m.purchaseValue)} />
            <Stat label="ROAS" value={f.roas(m.roas)} tone={m.roas !== null && m.roas >= thresholds.targetRoas ? "good" : undefined} />
            <Stat label="CPA" value={f.money(m.cpa)} />
            <Stat label="CTR (link)" value={f.pct(m.ctr)} />
            <Stat label="CPC (link)" value={f.money(m.cpc, true)} />
            <Stat label="CPM" value={f.money(m.cpm, true)} />
            <Stat label="Impressions" value={f.count(m.impressions)} />
            <Stat label="Reach" value={f.count(m.reach)} hint="Sum of daily reach, not unique people" />
            <Stat label="Link clicks" value={f.count(m.linkClicks)} />
            <Stat label="Days with spend" value={m.daysWithSpend} />
          </div>
          <div className="border-t border-line-2 p-5">
            <h3 className="mb-3 text-sm font-semibold">Daily performance</h3>
            <MetricChart data={daily} />
          </div>
        </Card>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* deployment timeline */}
        <Card>
          <CardHeader
            title="Deployment timeline"
            subtitle="Every use of this video in Meta Ads. Old deployments are never overwritten."
            action={manage && <ButtonLink href={`/deployments/new?creative=${c.id}`} size="sm" variant="secondary"><Plus className="size-4" /> Add</ButtonLink>}
          />
          {deployments.length === 0 ? (
            <EmptyState title="Never tested">
              This video has not been used in any Meta ad yet.
              {manage && <> Name the ad <span className="font-mono">{suggestedAdName(c.creative_code, c.name, 1)}</span> and it will be matched automatically on import, or add the deployment now.</>}
            </EmptyState>
          ) : (
            <ol className="relative space-y-0 p-5">
              {[...deployments].reverse().map((d, i, arr) => {
                const lastPeriod = d.periods[d.periods.length - 1];
                const stopped = d.end_date ?? (d.deployment_status !== "active" ? lastPeriod?.ended_on ?? null : null);
                return (
                  <li key={d.id} className="relative pb-6 pl-8 last:pb-0">
                    {i < arr.length - 1 && <span className="absolute left-[11px] top-7 h-[calc(100%-1.25rem)] w-px bg-line" aria-hidden />}
                    <span className="absolute left-0 top-0.5 grid size-6 place-items-center rounded-full bg-ink text-[11px] font-semibold text-white">{d.deployment_number}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">TEST {d.deployment_number}</p>
                      <DeploymentStatusBadge status={d.deployment_status} />
                      {d.match_source !== "manual" && <Badge>{d.match_source === "ad_name" ? "Matched by ad name" : d.match_source === "meta_sync" ? "Matched by Meta sync" : "Mapped from import"}</Badge>}
                    </div>
                    <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                      <div><dt className="inline text-ink-3">Campaign: </dt><dd className="inline">{d.ad.campaign ? <Link className="hover:underline" href={`/campaigns?c=${d.ad.campaign.id}`}>{d.ad.campaign.campaign_name}</Link> : "—"}</dd></div>
                      <div><dt className="inline text-ink-3">Ad set: </dt><dd className="inline">{d.ad.adset?.adset_name ?? "—"}</dd></div>
                      <div className="sm:col-span-2"><dt className="inline text-ink-3">Ad: </dt><dd className="inline">{d.ad.ad_name} <span className="font-mono text-xs text-ink-3">#{d.ad.meta_ad_id}</span></dd></div>
                      <div><dt className="inline text-ink-3">Started: </dt><dd className="inline">{f.date(d.start_date)}</dd></div>
                      <div><dt className="inline text-ink-3">{d.deployment_status === "active" ? "Status: " : "Stopped: "}</dt><dd className="inline">{d.deployment_status === "active" ? "Currently live" : f.date(stopped)}</dd></div>
                      {(d.audience_type || d.ad.adset?.audience_type) && <div><dt className="inline text-ink-3">Audience: </dt><dd className="inline">{d.audience_type ?? d.ad.adset?.audience_type}</dd></div>}
                      {d.objective && <div><dt className="inline text-ink-3">Objective: </dt><dd className="inline">{d.objective}</dd></div>}
                      {d.test_hypothesis && <div className="sm:col-span-2"><dt className="inline text-ink-3">Hypothesis: </dt><dd className="inline">{d.test_hypothesis}</dd></div>}
                      {d.notes && <div className="sm:col-span-2"><dt className="inline text-ink-3">Notes: </dt><dd className="inline">{d.notes}</dd></div>}
                    </dl>
                    {showPerf && (
                      <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-plane p-3 text-sm sm:grid-cols-6">
                        <div><p className="text-[11px] text-ink-3">Spend</p><p className="font-semibold tabular">{f.money(d.metrics.spend)}</p></div>
                        <div><p className="text-[11px] text-ink-3">Purchases</p><p className="font-semibold tabular">{f.count(d.metrics.purchases)}</p></div>
                        <div><p className="text-[11px] text-ink-3">ROAS</p><p className="font-semibold tabular">{f.roas(d.metrics.roas)}</p></div>
                        <div><p className="text-[11px] text-ink-3">CPA</p><p className="font-semibold tabular">{f.money(d.metrics.cpa)}</p></div>
                        <div><p className="text-[11px] text-ink-3">CTR</p><p className="font-semibold tabular">{f.pct(d.metrics.ctr)}</p></div>
                        <div><p className="text-[11px] text-ink-3">Days live</p><p className="font-semibold tabular">{d.daysLive}</p></div>
                      </div>
                    )}
                    {d.periods.length > 1 && (
                      <p className="mt-2 text-xs text-ink-3">
                        Active periods: {d.periods.map((p) => `${f.date(p.started_on)} – ${p.ended_on ? f.date(p.ended_on) : "now"}${p.stop_reason ? ` (${p.stop_reason})` : ""}`).join(" · ")}
                      </p>
                    )}
                    {manage && <div className="mt-3"><DeploymentStatusControl id={d.id} status={d.deployment_status} minDate={d.start_date} /></div>}
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        {/* notes + activity */}
        <div className="space-y-6">
          <Card>
            <CardHeader title="Notes & observations" subtitle="Dated history from the team" />
            <div className="p-5">
              <NoteForm creativeId={c.id} deployments={deployments.map((d) => ({ id: d.id, label: `Test ${d.deployment_number} · ${d.ad.adset?.adset_name ?? d.ad.ad_name}` }))} />
              <ul className="mt-5 space-y-4">
                {notes.length === 0 && <li className="text-sm text-ink-3">No notes yet.</li>}
                {notes.map((n) => (
                  <li key={n.id} className="border-l-2 border-line pl-3">
                    <p className="whitespace-pre-wrap text-sm">{n.note}</p>
                    <p className="mt-1 text-xs text-ink-3">
                      <Badge className="mr-1.5">{NOTE_TYPES[n.note_type as NoteType] ?? n.note_type}</Badge>
                      {(n.user_id && names.get(n.user_id)) || "—"} · {f.dateTime(n.created_at)}
                      {n.deployment_id && ` · Test ${deployments.find((d) => d.id === n.deployment_id)?.deployment_number ?? "?"}`}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card>
            <CardHeader title="History" subtitle="Everything that happened to this creative" />
            <ul className="max-h-96 space-y-3 overflow-y-auto p-5 text-sm">
              {activity.map((a) => (
                <li key={a.id}>
                  <p>{a.summary}</p>
                  <p className="text-xs text-ink-3">{(a.actor_id && names.get(a.actor_id)) || "System"} · {f.dateTime(a.created_at)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
