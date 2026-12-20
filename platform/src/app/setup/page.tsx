import { isSupabaseConfigured } from "@/lib/env";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (isSupabaseConfigured()) redirect("/");
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-semibold">Finish setting up Candii Creative Intelligence</h1>
      <p className="mt-2 text-ink-2">The app is not connected to a Supabase project yet. Add these environment variables and restart:</p>
      <pre className="mt-4 overflow-x-auto rounded-lg bg-ink p-4 text-sm text-white">{`NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
SUPABASE_SERVICE_ROLE_KEY=<service role key — server only>`}</pre>
      <p className="mt-4 text-sm text-ink-2">Full instructions are in <code>platform/README.md</code>.</p>
    </div>
  );
}
