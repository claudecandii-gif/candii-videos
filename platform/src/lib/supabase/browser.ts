"use client";
import { createBrowserClient } from "@supabase/ssr";
import { env } from "../env";

let client: ReturnType<typeof createBrowserClient> | null = null;
export function createClient() {
  client ??= createBrowserClient(env.supabaseUrl, env.supabaseAnonKey);
  return client;
}
