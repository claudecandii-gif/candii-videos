import { PageHeader } from "@/components/ui";
import { ImportWizard } from "@/components/import/import-wizard";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Import Meta report" };

export default async function ImportPage() {
  await requireMember("importData");
  const supabase = await createClient();
  const { data } = await supabase.from("creatives").select("id, creative_code, name").neq("status", "archived").order("creative_code").limit(2000);
  return (
    <>
      <PageHeader title="Import Meta report" subtitle="Upload a CSV or XLSX export from Meta Ads Manager. Works without any Meta API connection." />
      <ImportWizard creatives={data ?? []} />
    </>
  );
}
