import Link from "next/link";
import { Clapperboard, LayoutGrid, List } from "lucide-react";
import { ButtonLink, Card, EmptyState, Input, PageHeader, Select, Tabs, Button, cn } from "@/components/ui";
import { CreativeGrid, CreativeTable, NeverTestedTable } from "@/components/creatives/library-views";
import { requireMember } from "@/lib/auth";
import { getAngles, getProducts, getTeam, getThresholds, listCreatives } from "@/lib/data/queries";
import { can, CREATIVE_STATUSES, CREATIVE_STATUS_LABELS } from "@/lib/domain";
import { performanceLabel } from "@/lib/labels";

export const metadata = { title: "Creative Library" };

type SP = Record<string, string | undefined>;

export default async function CreativesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const profile = await requireMember();
  const sp = await searchParams;
  const view = sp.view === "never_tested" || sp.view === "archived" ? sp.view : "all";
  const layout = sp.layout === "table" ? "table" : "grid";
  const showPerf = can(profile.role, "viewPerformance");

  const [products, angles, team, thresholds, all] = await Promise.all([
    getProducts(),
    getAngles(),
    getTeam(),
    getThresholds(),
    listCreatives({ ...sp, view }),
  ]);
  const items = sp.signal && showPerf ? all.filter((i) => performanceLabel(i.metrics, thresholds) === sp.signal) : all;

  const qs = (patch: SP) => {
    const p = new URLSearchParams();
    Object.entries({ ...sp, ...patch }).forEach(([k, v]) => v && p.set(k, v));
    return `/creatives?${p.toString()}`;
  };
  const hasFilters = ["q", "product", "angle", "status", "uploader", "from", "to", "signal"].some((k) => sp[k]);

  return (
    <>
      <PageHeader
        title="Creative Library"
        subtitle="Every advertising video, uploaded once. Each is one creative, however many times it is deployed."
        actions={can(profile.role, "uploadCreative") && <ButtonLink href="/creatives/new" variant="brand">Upload Creative</ButtonLink>}
      />

      <Tabs
        active={view}
        items={[
          { key: "all", label: "All creatives", href: qs({ view: undefined }) },
          { key: "never_tested", label: "Never tested", href: qs({ view: "never_tested", status: undefined }) },
          { key: "archived", label: "Archived", href: qs({ view: "archived", status: undefined }) },
        ]}
      />

      <form className="mt-4 flex flex-wrap gap-2 [&>select]:w-auto [&>select]:min-w-40 [&>select]:flex-1 sm:[&>select]:flex-none" method="get">
        {view !== "all" && <input type="hidden" name="view" value={view} />}
        <input type="hidden" name="layout" value={layout} />
        <Input name="q" defaultValue={sp.q} placeholder="ID, name, hook, creator" className="w-full sm:w-64" aria-label="Search creatives" />
        <Select name="product" defaultValue={sp.product ?? ""} aria-label="Product">
          <option value="">All products</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select name="angle" defaultValue={sp.angle ?? ""} aria-label="Angle">
          <option value="">All angles</option>
          {angles.map((a) => <option key={a}>{a}</option>)}
        </Select>
        {view === "all" && (
          <Select name="status" defaultValue={sp.status ?? ""} aria-label="Status">
            <option value="">Any status</option>
            {CREATIVE_STATUSES.filter((s) => s !== "archived").map((s) => <option key={s} value={s}>{CREATIVE_STATUS_LABELS[s]}</option>)}
          </Select>
        )}
        <Select name="uploader" defaultValue={sp.uploader ?? ""} aria-label="Uploader">
          <option value="">Anyone</option>
          {team.map((t) => <option key={t.id} value={t.id}>{t.name || t.email}</option>)}
        </Select>
        {showPerf && view === "all" && (
          <Select name="signal" defaultValue={sp.signal ?? ""} aria-label="Performance category">
            <option value="">Any performance</option>
            {["Strong Performer", "Promising", "Average", "Early Testing", "Insufficient Data", "Underperforming", "High Spend, Low Return", "Not Tested"].map((l) => <option key={l}>{l}</option>)}
          </Select>
        )}
        <div className="flex gap-2">
          <Input type="date" name="from" defaultValue={sp.from} aria-label="Received from" title="Received from" className="w-40" />
          <Input type="date" name="to" defaultValue={sp.to} aria-label="Received to" title="Received to" className="w-40" />
        </div>
        <div className="flex w-full flex-wrap items-center gap-2">
          <Button type="submit" variant="secondary" size="sm">Apply filters</Button>
          {hasFilters && <ButtonLink href={view === "all" ? "/creatives" : `/creatives?view=${view}`} variant="ghost" size="sm">Clear</ButtonLink>}
          <span className="ml-auto self-center text-sm text-ink-3">{items.length} creative{items.length === 1 ? "" : "s"}</span>
          {view === "all" && (
            <div className="flex rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="Layout">
              <Link href={qs({ layout: "grid" })} className={cn("rounded-md p-1.5", layout === "grid" ? "bg-line-2 text-ink" : "text-ink-3")} aria-label="Grid view"><LayoutGrid className="size-4" /></Link>
              <Link href={qs({ layout: "table" })} className={cn("rounded-md p-1.5", layout === "table" ? "bg-line-2 text-ink" : "text-ink-3")} aria-label="Table view"><List className="size-4" /></Link>
            </div>
          )}
        </div>
      </form>

      <div className="mt-5">
        {items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Clapperboard className="size-8" />}
              title={view === "never_tested" ? "Every delivered creative has been tested" : hasFilters ? "No creatives match these filters" : "No creatives yet"}
              action={!hasFilters && view === "all" && can(profile.role, "uploadCreative") ? <ButtonLink href="/creatives/new" variant="brand">Upload the first creative</ButtonLink> : undefined}
            >
              {view === "never_tested" ? "Nothing is waiting: all delivered videos have at least one deployment." : undefined}
            </EmptyState>
          </Card>
        ) : view === "never_tested" ? (
          <Card>
            <div className="border-b border-line-2 px-5 py-3 text-sm text-ink-2">
              Delivered videos with <strong>no deployment yet</strong>, oldest first. Anything waiting more than 7 days is highlighted.
            </div>
            <NeverTestedTable items={items} />
          </Card>
        ) : layout === "table" ? (
          <Card><CreativeTable items={items} showPerf={showPerf} thresholds={thresholds} /></Card>
        ) : (
          <CreativeGrid items={items} showPerf={showPerf} thresholds={thresholds} />
        )}
      </div>
    </>
  );
}
