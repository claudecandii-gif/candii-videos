import Link from "next/link";
import { History } from "lucide-react";
import { Card, EmptyState, PageHeader, Select, Button } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTeam } from "@/lib/data/queries";
import * as f from "@/lib/format";

export const metadata = { title: "Team Activity" };

const ACTIONS: Record<string, string> = {
  "creative.uploaded": "Uploads",
  "creative.edited": "Edits",
  "creative.status_changed": "Status changes",
  "deployment.created": "Deployments",
  "deployment.status_changed": "Deployment status",
  "note.added": "Notes",
  "import.completed": "Imports",
  "user.role_changed": "Team changes",
  "settings.changed": "Settings",
};

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const profile = await requireMember();
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("activity_log").select("*").order("created_at", { ascending: false }).limit(300);
  if (sp.action) q = q.eq("action", sp.action);
  if (sp.user) q = q.eq("actor_id", sp.user);
  const [{ data }, team] = await Promise.all([q, getTeam()]);
  const names = new Map(team.map((t) => [t.id, t.name || t.email]));
  const rows = (data ?? []) as { id: number; action: string; summary: string; actor_id: string | null; creative_id: string | null; created_at: string }[];

  return (
    <>
      <PageHeader title="Team Activity" subtitle={profile.role === "admin" ? "Who did what, and when. Recorded automatically by the database." : "Activity on creatives. Admins also see imports, team and settings changes."} />
      <form method="get" className="mb-4 flex flex-wrap gap-2">
        <Select name="action" defaultValue={sp.action ?? ""} className="h-9 w-auto" aria-label="Type">
          <option value="">All activity</option>
          {Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select name="user" defaultValue={sp.user ?? ""} className="h-9 w-auto" aria-label="Person">
          <option value="">Everyone</option>
          {team.map((t) => <option key={t.id} value={t.id}>{t.name || t.email}</option>)}
        </Select>
        <Button variant="secondary" size="sm" className="h-9">Filter</Button>
      </form>
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<History className="size-8" />} title="No activity yet" />
        ) : (
          <ul className="divide-y divide-line-2">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className="w-36 shrink-0 text-xs text-ink-3">{f.dateTime(r.created_at)}</span>
                <span className="w-40 shrink-0 font-medium">{(r.actor_id && names.get(r.actor_id)) || "System / Meta sync"}</span>
                <span className="min-w-0 flex-1">
                  {r.creative_id ? <Link href={`/creatives/${r.creative_id}`} className="hover:underline">{r.summary}</Link> : r.summary}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
