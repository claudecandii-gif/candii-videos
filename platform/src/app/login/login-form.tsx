"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";
import { env } from "@/lib/env";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { mayCreateAccount } from "./actions";

export function LoginForm({ next, initialError }: { next: string; initialError?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    if (mode === "password") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
      else {
        router.replace(next);
        router.refresh();
      }
    } else {
      const shouldCreateUser = await mayCreateAccount(email).catch(() => false);
      // Implicit flow: the link carries the session itself, so it works on any device
      // (the code-based flow only works in the browser that asked for the link).
      const linkClient = createSupabaseClient(env.supabaseUrl, env.supabaseAnonKey, {
        auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { error } = await linkClient.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/finish?next=${encodeURIComponent(next)}`, shouldCreateUser },
      });
      if (error) setError(/signups not allowed/i.test(error.message) ? "There is no account for this e-mail yet. Ask an Admin to invite you." : error.message);
      else setSent(true);
    }
    setBusy(false);
  }

  return (
    <Card className="p-6">
      {sent ? (
        <Alert tone="good" title="Check your inbox">We sent a sign-in link to {email}.</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert tone="bad">{error}</Alert>}
          <Field label="Work e-mail">
            <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {mode === "password" && (
            <Field label="Password">
              <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <Button className="w-full" disabled={busy}>
            {busy ? "Please wait…" : mode === "password" ? "Sign in" : "Send sign-in link"}
          </Button>
          <button type="button" className="w-full text-center text-sm text-ink-2 hover:text-ink" onClick={() => setMode(mode === "password" ? "link" : "password")}>
            {mode === "password" ? "Email me a sign-in link instead" : "Use a password instead"}
          </button>
        </form>
      )}
    </Card>
  );
}
