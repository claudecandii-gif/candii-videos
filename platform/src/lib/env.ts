/** Environment configuration. See platform/.env.example for documentation. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
};

export function isSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

/** Server-only values. Never import this from a client component. */
export function serverEnv() {
  return {
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    metaAccessToken: process.env.META_ACCESS_TOKEN ?? "",
    metaAdAccountId: (process.env.META_AD_ACCOUNT_ID ?? "").replace(/^act_/, ""),
    metaAppSecret: process.env.META_APP_SECRET ?? "",
    metaApiVersion: process.env.META_API_VERSION ?? "v23.0",
    cronSecret: process.env.CRON_SECRET ?? "",
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  };
}
