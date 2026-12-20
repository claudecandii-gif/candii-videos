import { AppShell } from "@/components/shell";
import { requireMember } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireMember();
  return (
    <AppShell role={profile.role} name={profile.name || profile.email}>
      {children}
    </AppShell>
  );
}
