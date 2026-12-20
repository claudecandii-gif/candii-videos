import { getProfile } from "@/lib/auth";
import { Card } from "@/components/ui";

export default async function PendingPage() {
  const p = await getProfile();
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <Card className="max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold">Waiting for access</h1>
        <p className="mt-2 text-sm text-ink-2">
          You are signed in as <strong>{p?.email}</strong>, but an admin has not given this account a role yet
          {p && !p.active ? " (or it was deactivated)" : ""}. Ask the Candii owner to invite this e-mail address from Settings → Team.
        </p>
        <form action="/auth/signout" method="post" className="mt-5">
          <button className="text-sm font-medium text-accent hover:underline">Sign out</button>
        </form>
      </Card>
    </div>
  );
}
