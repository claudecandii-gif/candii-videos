import Link from "next/link";
import { Badge, Table, Td, Th } from "../ui";
import { CreativeStatusBadge, PerformanceLabelBadge } from "../status";
import { Thumb } from "./thumb";
import * as f from "@/lib/format";
import { performanceLabel, type PerformanceThresholds } from "@/lib/labels";
import type { LibraryItem } from "@/lib/data/queries";
import { daysBetween, todayIso } from "@/lib/dates";

export function CreativeGrid({ items, showPerf, thresholds }: { items: LibraryItem[]; showPerf: boolean; thresholds: PerformanceThresholds }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {items.map(({ creative: c, product, stats, metrics, thumbUrl }) => (
        <li key={c.id}>
          <Link href={`/creatives/${c.id}`} className="group block overflow-hidden rounded-xl border border-line bg-surface transition-shadow hover:shadow-md focus-visible:shadow-md">
            <Thumb url={thumbUrl} alt={c.name} className="aspect-[4/5] w-full" />
            <div className="space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="font-mono text-xs font-semibold text-brand">{c.creative_code}</span>
                <CreativeStatusBadge status={c.status} />
              </div>
              <p className="line-clamp-2 min-h-10 text-sm font-medium leading-5 text-ink group-hover:underline">{c.name}</p>
              <p className="truncate text-xs text-ink-3">
                {product?.name ?? "—"} · {c.angle ?? "No angle"} · {f.date(c.received_at)}
              </p>
              <dl className="grid grid-cols-3 gap-1 border-t border-line-2 pt-2 text-center">
                <div>
                  <dt className="text-[11px] text-ink-3">Tests</dt>
                  <dd className="text-sm font-semibold tabular">{stats.deployments_count}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-3">Campaigns</dt>
                  <dd className="text-sm font-semibold tabular">{stats.campaigns_count}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-3">{showPerf ? "ROAS" : "Live now"}</dt>
                  <dd className="text-sm font-semibold tabular">{showPerf ? f.roas(metrics.roas) : stats.active_deployments}</dd>
                </div>
              </dl>
              {showPerf &&
                (metrics.hasData ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-ink-2">
                    <span className="tabular">{f.money(metrics.spend)} · {f.count(metrics.purchases)} purch.</span>
                    <PerformanceLabelBadge label={performanceLabel(metrics, thresholds)} />
                  </div>
                ) : (
                  <p className="text-xs text-ink-3">{stats.deployments_count ? "No performance data yet" : "Not tested yet"}</p>
                ))}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function CreativeTable({ items, showPerf, thresholds }: { items: LibraryItem[]; showPerf: boolean; thresholds: PerformanceThresholds }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Creative</Th>
          <Th>Product</Th>
          <Th>Angle</Th>
          <Th>Received</Th>
          <Th>Status</Th>
          <Th align="right">Tests</Th>
          <Th align="right">Campaigns</Th>
          {showPerf && (
            <>
              <Th align="right">Spend</Th>
              <Th align="right">Purchases</Th>
              <Th align="right">ROAS</Th>
              <Th>Signal</Th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {items.map(({ creative: c, product, stats, metrics, thumbUrl }) => (
          <tr key={c.id} className="hover:bg-plane">
            <Td>
              <Link href={`/creatives/${c.id}`} className="flex items-center gap-3">
                <Thumb url={thumbUrl} alt="" className="h-12 w-10 shrink-0 rounded-md" />
                <span className="min-w-0">
                  <span className="block font-mono text-xs font-semibold text-brand">{c.creative_code}</span>
                  <span className="block max-w-64 truncate font-medium hover:underline">{c.name}</span>
                </span>
              </Link>
            </Td>
            <Td className="whitespace-nowrap">{product?.name}</Td>
            <Td className="whitespace-nowrap text-ink-2">{c.angle ?? "—"}</Td>
            <Td className="whitespace-nowrap text-ink-2">{f.date(c.received_at)}</Td>
            <Td><CreativeStatusBadge status={c.status} /></Td>
            <Td align="right">{stats.deployments_count}</Td>
            <Td align="right">{stats.campaigns_count}</Td>
            {showPerf && (
              <>
                <Td align="right">{f.money(metrics.spend)}</Td>
                <Td align="right">{f.count(metrics.purchases)}</Td>
                <Td align="right">{f.roas(metrics.roas)}</Td>
                <Td>{metrics.hasData ? <PerformanceLabelBadge label={performanceLabel(metrics, thresholds)} /> : <span className="text-xs text-ink-3">No data</span>}</Td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function NeverTestedTable({ items }: { items: LibraryItem[] }) {
  const today = todayIso();
  return (
    <Table>
      <thead>
        <tr>
          <Th>Preview</Th>
          <Th>Creative ID</Th>
          <Th>Video name</Th>
          <Th>Product</Th>
          <Th>Received</Th>
          <Th align="right">Days waiting</Th>
          <Th>Uploaded by</Th>
          <Th>Status</Th>
        </tr>
      </thead>
      <tbody>
        {items
          .slice()
          .sort((a, b) => a.creative.received_at.localeCompare(b.creative.received_at))
          .map(({ creative: c, product, thumbUrl, uploaderName }) => {
            const waiting = daysBetween(c.received_at, today);
            return (
              <tr key={c.id} className="hover:bg-plane">
                <Td>
                  <Link href={`/creatives/${c.id}`}>
                    <Thumb url={thumbUrl} alt={c.name} className="h-14 w-11 rounded-md" />
                  </Link>
                </Td>
                <Td><Link href={`/creatives/${c.id}`} className="font-mono text-xs font-semibold text-brand hover:underline">{c.creative_code}</Link></Td>
                <Td className="max-w-64 truncate font-medium">{c.name}</Td>
                <Td className="whitespace-nowrap">{product?.name}</Td>
                <Td className="whitespace-nowrap text-ink-2">{f.date(c.received_at)}</Td>
                <Td align="right">
                  <Badge tone={waiting > 14 ? "bad" : waiting > 7 ? "warn" : "neutral"}>{waiting} days</Badge>
                </Td>
                <Td className="whitespace-nowrap text-ink-2">{uploaderName ?? "—"}</Td>
                <Td><CreativeStatusBadge status={c.status} /></Td>
              </tr>
            );
          })}
      </tbody>
    </Table>
  );
}
