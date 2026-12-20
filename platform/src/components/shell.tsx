"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Clapperboard, History, LayoutDashboard, Lightbulb, LineChart, Megaphone, Menu, Rocket, Search, Settings, X, LogOut, Upload,
} from "lucide-react";
import { NAV_ITEMS } from "./nav-items";
import { can, ROLE_LABELS, type AppRole } from "@/lib/domain";
import { cn } from "./ui";

const ICONS = { LayoutDashboard, Clapperboard, Rocket, LineChart, Megaphone, Lightbulb, History, Settings };

function NavList({ role, onNavigate }: { role: AppRole; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="space-y-0.5" aria-label="Main">
      {NAV_ITEMS.filter((i) => !i.permission || can(role, i.permission)).map((item) => {
        const Icon = ICONS[item.icon as keyof typeof ICONS];
        const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-ink text-white" : "text-ink-2 hover:bg-line-2 hover:text-ink",
            )}
            aria-current={active ? "page" : undefined}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-1">
      <span className="grid size-8 place-items-center rounded-lg bg-brand text-sm font-bold text-white">C</span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold">Candii</span>
        <span className="block text-xs text-ink-3">Creative Intelligence</span>
      </span>
    </Link>
  );
}

function UserBox({ name, role }: { name: string; role: AppRole }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="text-xs text-ink-3">{ROLE_LABELS[role]}</p>
      </div>
      <form action="/auth/signout" method="post">
        <button className="rounded-md p-1.5 text-ink-3 hover:bg-line-2 hover:text-ink" title="Sign out" aria-label="Sign out">
          <LogOut className="size-4" />
        </button>
      </form>
    </div>
  );
}

export function GlobalSearch({ className }: { className?: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search Creative ID, name, campaign, ad set, Meta Ad ID…"
        aria-label="Search"
        className="h-10 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm placeholder:text-ink-3 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
      />
    </form>
  );
}

export function AppShell({ role, name, children }: { role: AppRole; name: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);

  return (
    <div className="min-h-dvh lg:pl-64">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface px-4 py-5 lg:flex">
        <Brand />
        <div className="mt-7 flex-1 overflow-y-auto">
          <NavList role={role} />
        </div>
        <UserBox name={name} role={role} />
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface px-4 py-5 shadow-xl">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} className="rounded-md p-2 text-ink-2 hover:bg-line-2" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-6 flex-1 overflow-y-auto">
              <NavList role={role} onNavigate={() => setOpen(false)} />
            </div>
            <UserBox name={name} role={role} />
          </div>
        </div>
      )}

      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
          <button onClick={() => setOpen(true)} className="-ml-1 rounded-md p-2 text-ink-2 hover:bg-line-2 lg:hidden" aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <GlobalSearch className="flex-1 max-w-xl" />
          {can(role, "uploadCreative") && (
            <Link href="/creatives/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-3 text-sm font-medium text-white hover:bg-brand/90 sm:px-4">
              <Upload className="size-4" aria-hidden />
              <span className="hidden sm:inline">Upload Creative</span>
            </Link>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
