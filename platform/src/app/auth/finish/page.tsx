"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";

/**
 * Sign-in links (magic link, first sign-up, invitation) land here with the session
 * in the URL fragment (#access_token=…). The fragment never reaches the server, so the
 * browser stores the session itself. Works when the e-mail is opened on any device.
 */
export default function FinishSignIn() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const nextParam = query.get("next") ?? "/";
    const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

    const fail = (message: string) => {
      setError(message);
      window.location.replace("/login?error=" + encodeURIComponent(message));
    };

    const linkError = hash.get("error_description") ?? query.get("error_description");
    if (linkError) return fail("This sign-in link has expired or was already used. Request a new one.");

    // A link from the older code-based flow: let the server route handle it.
    const code = query.get("code");
    if (code) {
      window.location.replace(`/auth/callback?code=${encodeURIComponent(code)}&next=${encodeURIComponent(next)}`);
      return;
    }

    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    if (!access_token || !refresh_token) return fail("This sign-in link is incomplete. Request a new one.");

    createClient()
      .auth.setSession({ access_token, refresh_token })
      .then(({ error: e }: { error: unknown }) => {
        if (e) return fail("Could not sign you in. Request a new link.");
        window.location.replace(next);
      });
  }, []);

  return (
    <main className="grid min-h-screen place-items-center p-6 text-sm text-ink-2">
      {error ?? "Signing you in…"}
    </main>
  );
}
