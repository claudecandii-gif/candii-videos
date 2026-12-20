/**
 * Converts Meta Marketing API Insights rows (level=ad, time_increment=1) into
 * the same row shape the CSV import produces.
 *
 * Purchases: Meta reports several overlapping action types for the same
 * purchase. We take ONE type per metric, in priority order — never a sum — so a
 * purchase is never counted twice. "omni_*" matches Ads Manager's default
 * "Purchases" column.
 */
import type { NormalisedRow } from "../import/meta-report";

export interface MetaAction {
  action_type: string;
  value: string;
}

export interface MetaInsightRow {
  account_currency?: string;
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id: string;
  ad_name?: string;
  date_start: string;
  date_stop: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  inline_link_clicks?: string;
  inline_link_click_ctr?: string;
  cost_per_inline_link_click?: string;
  cpm?: string;
  outbound_clicks?: MetaAction[];
  outbound_clicks_ctr?: MetaAction[];
  actions?: MetaAction[];
  action_values?: MetaAction[];
  purchase_roas?: MetaAction[];
}

export const INSIGHT_FIELDS = [
  "account_currency", "campaign_id", "campaign_name", "adset_id", "adset_name", "ad_id", "ad_name",
  "spend", "impressions", "reach", "frequency", "inline_link_clicks", "inline_link_click_ctr",
  "cost_per_inline_link_click", "cpm", "outbound_clicks", "outbound_clicks_ctr", "actions",
  "action_values", "purchase_roas",
] as const;

export const ACTION_PRIORITY = {
  purchase: ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase", "onsite_web_purchase"],
  add_to_cart: ["omni_add_to_cart", "add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"],
  initiate_checkout: ["omni_initiated_checkout", "initiate_checkout", "offsite_conversion.fb_pixel_initiate_checkout"],
  landing_page_view: ["landing_page_view", "omni_landing_page_view"],
  outbound_click: ["outbound_click"],
} as const;

function n(v: string | undefined | null): number | null {
  if (v === undefined || v === null || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}

/**
 * Value of the first action type (by priority) present in the list.
 * The Insights API omits action types with zero count, so when the list was
 * requested an absent type means 0. `undefined` list (field not returned) => null.
 */
export function pickAction(list: MetaAction[] | undefined, types: readonly string[]): number | null {
  if (!list) return 0;
  for (const t of types) {
    const hit = list.find((a) => a.action_type === t);
    if (hit) return n(hit.value);
  }
  return 0;
}

export function insightToRow(r: MetaInsightRow): NormalisedRow {
  const spend = n(r.spend) ?? 0;
  const impressions = n(r.impressions) ?? 0;
  const purchases = pickAction(r.actions, ACTION_PRIORITY.purchase);
  const value = pickAction(r.action_values, ACTION_PRIORITY.purchase);
  const roasList = r.purchase_roas;
  const roas = roasList?.length ? n(roasList[0].value) : null;
  return {
    report_date: r.date_start,
    meta_ad_id: r.ad_id,
    meta_campaign_id: r.campaign_id ?? null,
    campaign_name: r.campaign_name ?? null,
    meta_adset_id: r.adset_id ?? null,
    adset_name: r.adset_name ?? null,
    ad_name: r.ad_name ?? null,
    effective_status: null,
    currency: r.account_currency ?? "INR",
    spend,
    impressions,
    reach: n(r.reach),
    frequency: n(r.frequency),
    link_clicks: n(r.inline_link_clicks) ?? (impressions > 0 ? 0 : null),
    outbound_clicks: r.outbound_clicks ? pickAction(r.outbound_clicks, ACTION_PRIORITY.outbound_click) : impressions > 0 ? 0 : null,
    link_ctr: n(r.inline_link_click_ctr),
    outbound_ctr: r.outbound_clicks_ctr?.length ? n(r.outbound_clicks_ctr[0].value) : null,
    cpc: n(r.cost_per_inline_link_click),
    cpm: n(r.cpm),
    landing_page_views: pickAction(r.actions, ACTION_PRIORITY.landing_page_view),
    add_to_carts: pickAction(r.actions, ACTION_PRIORITY.add_to_cart),
    checkouts: pickAction(r.actions, ACTION_PRIORITY.initiate_checkout),
    purchases,
    purchase_conversion_value: value,
    cost_per_purchase: purchases ? spend / purchases : null,
    purchase_roas: roas,
    extra_metrics: {},
  };
}

/** Meta Graph API error codes we treat specially. */
export function classifyMetaError(code: number | undefined, subcode?: number): "auth" | "rate_limit" | "permission" | "other" {
  if (code === 190 || code === 102 || subcode === 463 || subcode === 467) return "auth";
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 80000 || code === 80004) return "rate_limit";
  if (code === 10 || code === 200 || code === 294) return "permission";
  return "other";
}
