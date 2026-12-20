/**
 * Metric definitions used everywhere in the app.
 *
 * Every ratio is computed from summed totals — never by averaging daily or
 * per-deployment ratios. `null` means "not available" (shown as N/A), which is
 * different from zero.
 *
 * CTR in this app always means LINK CTR = link clicks / impressions × 100
 * (Meta's "CTR (link click-through rate)"). CPC = spend / link clicks.
 */

/** Totals as returned by the SQL function performance_rollup(). */
export interface PerformanceTotals {
  rows_count: number;
  spend: number | null;
  impressions: number | null;
  reach_sum: number | null;
  link_clicks: number | null;
  /** impressions on rows that reported link clicks (CTR denominator) */
  ctr_impressions: number | null;
  /** spend on rows that reported link clicks (CPC numerator) */
  cpc_spend: number | null;
  outbound_clicks: number | null;
  outbound_impressions: number | null;
  landing_page_views: number | null;
  add_to_carts: number | null;
  checkouts: number | null;
  purchases: number | null;
  /** spend on rows that reported purchases (CPA numerator) */
  cpa_spend: number | null;
  purchase_value: number | null;
  /** spend on rows that reported purchase value (ROAS denominator) */
  roas_spend: number | null;
  first_date: string | null;
  last_date: string | null;
  days_with_spend: number;
}

export interface DerivedMetrics {
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  linkClicks: number | null;
  outboundClicks: number | null;
  landingPageViews: number | null;
  addToCarts: number | null;
  checkouts: number | null;
  purchases: number | null;
  purchaseValue: number | null;
  ctr: number | null;
  outboundCtr: number | null;
  cpc: number | null;
  cpm: number | null;
  cpa: number | null;
  roas: number | null;
  /** purchases / link clicks × 100 */
  conversionRate: number | null;
  firstDate: string | null;
  lastDate: string | null;
  daysWithSpend: number;
  hasData: boolean;
}

/** a / b, or null when either side is missing or b is zero. */
export function safeDivide(a: number | null | undefined, b: number | null | undefined): number | null {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  return a / b;
}

function times(v: number | null, k: number): number | null {
  return v === null ? null : v * k;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** PostgREST returns numeric columns as strings; normalise a raw roll-up row. */
export function normaliseTotals(raw: Record<string, unknown> | null | undefined): PerformanceTotals {
  const r = raw ?? {};
  return {
    rows_count: num(r.rows_count) ?? 0,
    spend: num(r.spend),
    impressions: num(r.impressions),
    reach_sum: num(r.reach_sum),
    link_clicks: num(r.link_clicks),
    ctr_impressions: num(r.ctr_impressions),
    cpc_spend: num(r.cpc_spend),
    outbound_clicks: num(r.outbound_clicks),
    outbound_impressions: num(r.outbound_impressions),
    landing_page_views: num(r.landing_page_views),
    add_to_carts: num(r.add_to_carts),
    checkouts: num(r.checkouts),
    purchases: num(r.purchases),
    cpa_spend: num(r.cpa_spend),
    purchase_value: num(r.purchase_value),
    roas_spend: num(r.roas_spend),
    first_date: (r.first_date as string) ?? null,
    last_date: (r.last_date as string) ?? null,
    days_with_spend: num(r.days_with_spend) ?? 0,
  };
}

export const EMPTY_TOTALS: PerformanceTotals = normaliseTotals({});

export function deriveMetrics(t: PerformanceTotals): DerivedMetrics {
  const hasData = t.rows_count > 0;
  return {
    spend: hasData ? t.spend : null,
    impressions: hasData ? t.impressions : null,
    reach: t.reach_sum,
    linkClicks: t.link_clicks,
    outboundClicks: t.outbound_clicks,
    landingPageViews: t.landing_page_views,
    addToCarts: t.add_to_carts,
    checkouts: t.checkouts,
    purchases: t.purchases,
    purchaseValue: t.purchase_value,
    ctr: times(safeDivide(t.link_clicks, t.ctr_impressions), 100),
    outboundCtr: times(safeDivide(t.outbound_clicks, t.outbound_impressions), 100),
    cpc: safeDivide(t.cpc_spend, t.link_clicks),
    cpm: times(safeDivide(t.spend, t.impressions), 1000),
    cpa: safeDivide(t.cpa_spend, t.purchases),
    roas: safeDivide(t.purchase_value, t.roas_spend),
    conversionRate: times(safeDivide(t.purchases, t.link_clicks), 100),
    firstDate: t.first_date,
    lastDate: t.last_date,
    daysWithSpend: t.days_with_spend,
    hasData,
  };
}

/** Row-level helpers for a single daily record (same formulas, same safety). */
export const rowMetrics = {
  cpm: (spend: number | null, impressions: number | null) => times(safeDivide(spend, impressions), 1000),
  ctr: (clicks: number | null, impressions: number | null) => times(safeDivide(clicks, impressions), 100),
  cpc: (spend: number | null, clicks: number | null) => safeDivide(spend, clicks),
  cpa: (spend: number | null, purchases: number | null) => safeDivide(spend, purchases),
  roas: (value: number | null, spend: number | null) => safeDivide(value, spend),
  frequency: (impressions: number | null, reach: number | null) => safeDivide(impressions, reach),
};
