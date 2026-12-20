/**
 * Parsing of Meta Ads Manager exports (CSV / XLSX) into daily ad rows.
 *
 * Expected export: Ads Manager → Ads tab → Breakdown "By time → Day" →
 * columns include "Ad ID" (and ideally "Campaign ID" / "Ad set ID").
 * One row per ad per day. Other breakdowns (placement, age, …) are rejected
 * because they would split one ad-day into several rows.
 */
import { isIsoDate } from "../dates";

export type ImportField =
  | "report_date" | "report_end"
  | "meta_campaign_id" | "campaign_name" | "meta_adset_id" | "adset_name" | "meta_ad_id" | "ad_name"
  | "effective_status"
  | "spend" | "impressions" | "reach" | "frequency"
  | "link_clicks" | "outbound_clicks" | "link_ctr" | "outbound_ctr" | "cpc" | "cpm"
  | "landing_page_views" | "add_to_carts" | "checkouts"
  | "purchases" | "purchase_conversion_value" | "cost_per_purchase" | "purchase_roas";

export const FIELD_INFO: Record<ImportField, { label: string; required?: boolean; kind: "date" | "id" | "text" | "number" | "integer" }> = {
  report_date: { label: "Date (Day / Reporting starts)", required: true, kind: "date" },
  report_end: { label: "Reporting ends", kind: "date" },
  meta_campaign_id: { label: "Campaign ID", kind: "id" },
  campaign_name: { label: "Campaign name", kind: "text" },
  meta_adset_id: { label: "Ad set ID", kind: "id" },
  adset_name: { label: "Ad set name", kind: "text" },
  meta_ad_id: { label: "Ad ID", required: true, kind: "id" },
  ad_name: { label: "Ad name", kind: "text" },
  effective_status: { label: "Ad delivery", kind: "text" },
  spend: { label: "Amount spent", required: true, kind: "number" },
  impressions: { label: "Impressions", required: true, kind: "integer" },
  reach: { label: "Reach", kind: "integer" },
  frequency: { label: "Frequency", kind: "number" },
  link_clicks: { label: "Link clicks", kind: "integer" },
  outbound_clicks: { label: "Outbound clicks", kind: "integer" },
  link_ctr: { label: "CTR (link)", kind: "number" },
  outbound_ctr: { label: "Outbound CTR", kind: "number" },
  cpc: { label: "CPC (cost per link click)", kind: "number" },
  cpm: { label: "CPM", kind: "number" },
  landing_page_views: { label: "Landing page views", kind: "integer" },
  add_to_carts: { label: "Adds to cart", kind: "number" },
  checkouts: { label: "Checkouts initiated", kind: "number" },
  purchases: { label: "Purchases", kind: "number" },
  purchase_conversion_value: { label: "Purchases conversion value", kind: "number" },
  cost_per_purchase: { label: "Cost per purchase", kind: "number" },
  purchase_roas: { label: "Purchase ROAS", kind: "number" },
};

export const ALL_FIELDS = Object.keys(FIELD_INFO) as ImportField[];

/** Known header spellings (normalised: lower case, currency suffix removed). */
const ALIASES: Record<ImportField, string[]> = {
  report_date: ["day", "date", "reporting starts", "reporting start", "date start", "date_start"],
  report_end: ["reporting ends", "reporting end", "date stop", "date_stop"],
  meta_campaign_id: ["campaign id", "campaign_id"],
  campaign_name: ["campaign name", "campaign_name", "campaign"],
  meta_adset_id: ["ad set id", "adset id", "adset_id", "ad set_id"],
  adset_name: ["ad set name", "adset name", "adset_name", "ad set"],
  meta_ad_id: ["ad id", "ad_id"],
  ad_name: ["ad name", "ad_name", "ad"],
  effective_status: ["ad delivery", "delivery", "delivery status", "effective status", "effective_status"],
  spend: ["amount spent", "spend", "amount spent (inr)", "cost"],
  impressions: ["impressions"],
  reach: ["reach"],
  frequency: ["frequency"],
  link_clicks: ["link clicks", "inline link clicks", "inline_link_clicks", "clicks (link)"],
  outbound_clicks: ["outbound clicks", "outbound_clicks"],
  link_ctr: ["ctr (link click-through rate)", "link ctr", "ctr (link)", "inline link click ctr", "inline_link_click_ctr"],
  outbound_ctr: ["outbound ctr (click-through rate)", "outbound ctr", "outbound_clicks_ctr"],
  cpc: ["cpc (cost per link click)", "cost per link click", "cost_per_inline_link_click"],
  cpm: ["cpm (cost per 1,000 impressions)", "cpm (cost per 1000 impressions)", "cpm"],
  landing_page_views: ["landing page views", "website landing page views"],
  add_to_carts: ["adds to cart", "website adds to cart", "add to cart", "adds to cart (website)"],
  checkouts: ["checkouts initiated", "website checkouts initiated", "initiate checkout", "initiated checkouts"],
  purchases: ["purchases", "website purchases", "purchase"],
  purchase_conversion_value: ["purchases conversion value", "purchase conversion value", "website purchases conversion value", "purchases value"],
  cost_per_purchase: ["cost per purchase", "cost per website purchase"],
  purchase_roas: ["purchase roas (return on ad spend)", "purchase roas", "website purchase roas (return on advertising spend)", "website purchase roas (return on ad spend)", "roas"],
};

const CURRENCY_SUFFIX = /\s*\(([a-z]{3})\)\s*$/;

export function normaliseHeader(h: string): string {
  return h
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(CURRENCY_SUFFIX, "");
}

export function detectCurrency(headers: string[]): string | null {
  for (const h of headers) {
    const n = h.trim().toLowerCase();
    if (n.startsWith("amount spent") || n.startsWith("cost per") || n.startsWith("cpc") || n.startsWith("cpm")) {
      const m = n.match(CURRENCY_SUFFIX);
      if (m) return m[1].toUpperCase();
    }
  }
  return null;
}

export type ColumnMapping = Partial<Record<ImportField, string>>;

/** Guess which column holds which field. Exact alias matches only — nothing fuzzy. */
export function autoMapHeaders(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const used = new Set<string>();
  for (const field of ALL_FIELDS) {
    for (const alias of ALIASES[field]) {
      const hit = headers.find((h) => !used.has(h) && normaliseHeader(h) === alias);
      if (hit) {
        mapping[field] = hit;
        used.add(hit);
        break;
      }
    }
  }
  return mapping;
}

export function missingRequired(mapping: ColumnMapping): ImportField[] {
  return ALL_FIELDS.filter((f) => FIELD_INFO[f].required && !mapping[f]);
}

/**
 * Count/value metrics. When their column is present in the export, a blank cell
 * means zero (Meta's convention); when the column is absent the metric is N/A.
 */
export const ADDITIVE = new Set<ImportField>([
  "spend", "impressions", "reach", "link_clicks", "outbound_clicks", "landing_page_views",
  "add_to_carts", "checkouts", "purchases", "purchase_conversion_value",
]);

const EMPTY = new Set(["", "-", "—", "–", "n/a", "na", "null", "none", "--"]);

/** Parses "1,234.50", "₹1,234", "2.5%", "3.1x". Returns null for blank / not reported. */
export function parseNumber(v: unknown): number | null | "invalid" {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : "invalid";
  const s = String(v).trim();
  if (EMPTY.has(s.toLowerCase())) return null;
  const cleaned = s.replace(/[₹$€£,\s%]/g, "").replace(/x$/i, "").replace(/^INR/i, "");
  if (cleaned === "") return null;
  if (!/^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(cleaned)) return "invalid";
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : "invalid";
}

export type DateOrder = "DMY" | "MDY";

export function parseDate(v: unknown, order: DateOrder = "DMY"): string | null | "invalid" {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "invalid";
    // xlsx dates are midnight in local/UTC; use the UTC calendar date
    return v.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (EMPTY.has(s.toLowerCase())) return null;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const out = `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
    return isIsoDate(out) ? out : "invalid";
  }
  const sl = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (sl) {
    const [a, b, y] = [sl[1], sl[2], sl[3]];
    const [d, m] = order === "DMY" ? [a, b] : [b, a];
    const out = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    return isIsoDate(out) ? out : "invalid";
  }
  return "invalid";
}

/** Meta object IDs are 15–19 digit strings. Excel can silently round them. */
export function parseMetaId(v: unknown): string | null | "invalid" | "rounded" {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) return "rounded";
    return String(v);
  }
  const s = String(v).trim().replace(/^'/, "");
  if (EMPTY.has(s.toLowerCase())) return null;
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(s)) return "rounded";
  if (!/^\d{3,30}$/.test(s)) return "invalid";
  return s;
}

export interface NormalisedRow {
  report_date: string;
  meta_ad_id: string;
  meta_campaign_id: string | null;
  campaign_name: string | null;
  meta_adset_id: string | null;
  adset_name: string | null;
  ad_name: string | null;
  effective_status: string | null;
  currency: string;
  spend: number;
  impressions: number;
  reach: number | null;
  frequency: number | null;
  link_clicks: number | null;
  outbound_clicks: number | null;
  link_ctr: number | null;
  outbound_ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  landing_page_views: number | null;
  add_to_carts: number | null;
  checkouts: number | null;
  purchases: number | null;
  purchase_conversion_value: number | null;
  cost_per_purchase: number | null;
  purchase_roas: number | null;
  extra_metrics: Record<string, string>;
}

export interface RowIssue {
  row: number; // 1-based data row number (header = row 0)
  message: string;
}

export interface ParseResult {
  rows: NormalisedRow[];
  errors: RowIssue[];
  skipped: RowIssue[];
  currency: string;
  dateFrom: string | null;
  dateTo: string | null;
}

const DELIVERY_MAP: Record<string, string> = {
  active: "ACTIVE",
  inactive: "PAUSED",
  "not delivering": "PAUSED",
  paused: "PAUSED",
  off: "PAUSED",
  completed: "COMPLETED",
  rejected: "DISAPPROVED",
  "campaign off": "CAMPAIGN_PAUSED",
  "ad set off": "ADSET_PAUSED",
  archived: "ARCHIVED",
  deleted: "DELETED",
};

export function normaliseDelivery(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toLowerCase();
  if (!s) return null;
  return DELIVERY_MAP[s] ?? s.toUpperCase().replace(/\s+/g, "_");
}

export function parseRows(
  records: Record<string, unknown>[],
  mapping: ColumnMapping,
  opts: { dateOrder?: DateOrder; currency?: string; headers?: string[] } = {},
): ParseResult {
  const errors: RowIssue[] = [];
  const skipped: RowIssue[] = [];
  const rows: NormalisedRow[] = [];
  const seen = new Map<string, number>();
  const currency = opts.currency ?? detectCurrency(opts.headers ?? Object.keys(records[0] ?? {})) ?? "INR";
  const mappedCols = new Set(Object.values(mapping));
  let dateFrom: string | null = null;
  let dateTo: string | null = null;

  records.forEach((rec, i) => {
    const rowNo = i + 1;
    const get = (f: ImportField) => (mapping[f] ? rec[mapping[f]!] : undefined);
    const problems: string[] = [];

    const rawAdId = get("meta_ad_id");
    const adId = parseMetaId(rawAdId);
    const allBlank = Object.values(rec).every((v) => v === null || v === undefined || String(v).trim() === "");
    if (allBlank) return;
    if (adId === null) {
      skipped.push({ row: rowNo, message: "No Ad ID — summary/total row skipped" });
      return;
    }
    if (adId === "rounded") problems.push(`Ad ID "${String(rawAdId)}" was rounded by Excel — export as CSV or format the ID column as text`);
    else if (adId === "invalid") problems.push(`Ad ID "${String(rawAdId)}" is not a valid Meta ID`);

    const date = parseDate(get("report_date"), opts.dateOrder);
    if (date === null) problems.push("Missing date");
    else if (date === "invalid") problems.push(`Date "${String(get("report_date"))}" is not recognised`);
    if (mapping.report_end) {
      const end = parseDate(get("report_end"), opts.dateOrder);
      if (typeof end === "string" && end !== "invalid" && typeof date === "string" && end !== date) {
        problems.push(`Row covers ${date} to ${end}. Export with the "Day" breakdown so each row is one day`);
      }
    }

    const ids: Record<string, string | null> = {};
    for (const f of ["meta_campaign_id", "meta_adset_id"] as const) {
      const v = parseMetaId(get(f));
      if (v === "rounded") problems.push(`${FIELD_INFO[f].label} was rounded by Excel — export as CSV`);
      else if (v === "invalid") problems.push(`${FIELD_INFO[f].label} "${String(get(f))}" is not a valid Meta ID`);
      ids[f] = typeof v === "string" && v !== "invalid" && v !== "rounded" ? v : null;
    }
    if (ids.meta_adset_id && !ids.meta_campaign_id) {
      problems.push("Ad set ID present without Campaign ID");
    }

    const nums: Partial<Record<ImportField, number | null>> = {};
    for (const f of ALL_FIELDS) {
      const kind = FIELD_INFO[f].kind;
      if (kind !== "number" && kind !== "integer") continue;
      if (!mapping[f]) {
        nums[f] = null;
        continue;
      }
      const v = parseNumber(get(f));
      if (v === "invalid") {
        problems.push(`${FIELD_INFO[f].label} "${String(get(f))}" is not a number`);
        nums[f] = null;
      } else if (v !== null && v < 0) {
        problems.push(`${FIELD_INFO[f].label} cannot be negative`);
        nums[f] = null;
      } else if (v === null) {
        // The column is in the report but the cell is blank: Meta leaves counts
        // blank when they are zero. Ratios stay null (they are undefined).
        nums[f] = ADDITIVE.has(f) ? 0 : null;
      } else {
        nums[f] = kind === "integer" ? Math.round(v) : v;
      }
    }

    if (problems.length) {
      errors.push({ row: rowNo, message: problems.join("; ") });
      return;
    }
    const key = `${date}|${adId}`;
    if (seen.has(key)) {
      errors.push({
        row: rowNo,
        message: `Same ad and date as row ${seen.get(key)}. The export probably has an extra breakdown (placement, age, gender…) — use only the Day breakdown`,
      });
      return;
    }
    seen.set(key, rowNo);

    const extra: Record<string, string> = {};
    for (const [col, v] of Object.entries(rec)) {
      if (mappedCols.has(col) || v === null || v === undefined) continue;
      const s = v instanceof Date ? v.toISOString() : String(v).trim();
      if (s !== "") extra[col] = s.slice(0, 500);
    }

    const text = (f: ImportField) => {
      const v = get(f);
      if (v === null || v === undefined) return null;
      const s = String(v).trim();
      return s === "" ? null : s.slice(0, 500);
    };

    const d = date as string;
    if (!dateFrom || d < dateFrom) dateFrom = d;
    if (!dateTo || d > dateTo) dateTo = d;

    rows.push({
      report_date: d,
      meta_ad_id: adId as string,
      meta_campaign_id: ids.meta_campaign_id,
      campaign_name: text("campaign_name"),
      meta_adset_id: ids.meta_adset_id,
      adset_name: text("adset_name"),
      ad_name: text("ad_name"),
      effective_status: normaliseDelivery(get("effective_status")),
      currency,
      // Meta leaves these blank when there was no delivery that day
      spend: nums.spend ?? 0,
      impressions: nums.impressions ?? 0,
      reach: nums.reach ?? null,
      frequency: nums.frequency ?? null,
      link_clicks: nums.link_clicks ?? null,
      outbound_clicks: nums.outbound_clicks ?? null,
      link_ctr: nums.link_ctr ?? null,
      outbound_ctr: nums.outbound_ctr ?? null,
      cpc: nums.cpc ?? null,
      cpm: nums.cpm ?? null,
      landing_page_views: nums.landing_page_views ?? null,
      add_to_carts: nums.add_to_carts ?? null,
      checkouts: nums.checkouts ?? null,
      purchases: nums.purchases ?? null,
      purchase_conversion_value: nums.purchase_conversion_value ?? null,
      cost_per_purchase: nums.cost_per_purchase ?? null,
      purchase_roas: nums.purchase_roas ?? null,
      extra_metrics: extra,
    });
  });

  return { rows, errors, skipped, currency, dateFrom, dateTo };
}
