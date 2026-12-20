import { PageHeader } from "@/components/ui";
import { DeploymentForm } from "@/components/deployments/deployment-form";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchStats } from "@/lib/data/queries";

export const metadata = { title: "Add deployment" };

export default async function NewDeploymentPage({ searchParams }: { searchParams: Promise<{ creative?: string }> }) {
  await requireMember("manageDeployments");
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("creatives").select("id, creative_code, name").neq("status", "archived").order("creative_code").limit(2000);
  const creatives = data ?? [];
  const stats = await fetchStats(supabase, creatives.map((c) => c.id));
  return (
    <>
      <PageHeader title="Add deployment" subtitle="Record one use of a creative in one Meta ad. Pausing and resuming later stays on this same deployment." />
      <DeploymentForm
        creatives={creatives.map((c) => ({ ...c, tests: stats.get(c.id)?.deployments_count ?? 0 }))}
        initialCreativeId={creatives.some((c) => c.id === sp.creative) ? sp.creative : undefined}
      />
    </>
  );
}
