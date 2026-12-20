import { PageHeader } from "@/components/ui";
import { UploadForm } from "@/components/creatives/upload-form";
import { requireMember } from "@/lib/auth";
import { getAngles, getProducts } from "@/lib/data/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Upload creative" };

export default async function NewCreativePage() {
  await requireMember("uploadCreative");
  const supabase = await createClient();
  const [products, angles, parents] = await Promise.all([
    getProducts(),
    getAngles(),
    supabase.from("creatives").select("id, creative_code, name").neq("status", "archived").order("creative_code").limit(1000),
  ]);
  return (
    <>
      <PageHeader title="Upload creative" subtitle="Video, name and product are all that's required. Everything else can be added later." />
      <UploadForm products={products.filter((p) => p.active)} angles={angles} parents={parents.data ?? []} />
    </>
  );
}
