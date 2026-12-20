import type { DerivedMetrics } from "./metrics";

export interface PerformanceThresholds {
  /** below this spend (₹) AND purchases there is not enough data to judge */
  minSpendForSignal: number;
  minPurchasesForSignal: number;
  winnerMinSpend: number;
  winnerMinPurchases: number;
  targetRoas: number;
  breakEvenRoas: number;
  highSpend: number;
  /** link CTR % considered high */
  highCtr: number;
  lowCtr: number;
  minClicksForConversion: number;
  /** purchases / link clicks % considered low */
  lowConversionRate: number;
}

export const DEFAULT_THRESHOLDS: PerformanceThresholds = {
  minSpendForSignal: 1000,
  minPurchasesForSignal: 3,
  winnerMinSpend: 5000,
  winnerMinPurchases: 10,
  targetRoas: 2,
  breakEvenRoas: 1,
  highSpend: 5000,
  highCtr: 1.5,
  lowCtr: 0.6,
  minClicksForConversion: 100,
  lowConversionRate: 1,
};

export function parseThresholds(value: unknown): PerformanceThresholds {
  const out = { ...DEFAULT_THRESHOLDS };
  if (value && typeof value === "object") {
    for (const key of Object.keys(out) as (keyof PerformanceThresholds)[]) {
      const v = Number((value as Record<string, unknown>)[key]);
      if (Number.isFinite(v) && v >= 0) out[key] = v;
    }
  }
  return out;
}

export type PerformanceLabel =
  | "Not Tested"
  | "Insufficient Data"
  | "Early Testing"
  | "Strong Performer"
  | "Promising"
  | "High Spend, Low Return"
  | "Underperforming"
  | "Average";

export const LABEL_DESCRIPTIONS: Record<PerformanceLabel, string> = {
  "Not Tested": "No performance data yet",
  "Insufficient Data": "Too little spend and too few purchases to judge",
  "Early Testing": "Some signal, but below the volume needed to call it",
  "Strong Performer": "ROAS at or above target with enough spend and purchases",
  Promising: "ROAS at or above target, but not enough volume to call it a winner",
  "High Spend, Low Return": "Spent a lot with ROAS below break-even",
  Underperforming: "Enough data, ROAS below target",
  Average: "Enough data, ROAS between break-even and target",
};

/**
 * Confidence-aware label. A high ROAS from very little spend or one purchase
 * is never called a winner.
 */
export function performanceLabel(m: DerivedMetrics, t: PerformanceThresholds): PerformanceLabel {
  if (!m.hasData) return "Not Tested";
  const spend = m.spend ?? 0;
  const purchases = m.purchases ?? 0;
  const roas = m.roas;

  if (spend < t.minSpendForSignal && purchases < t.minPurchasesForSignal) return "Insufficient Data";
  if (roas !== null && roas < t.breakEvenRoas && spend >= t.highSpend) return "High Spend, Low Return";
  if (roas !== null && roas >= t.targetRoas) {
    if (spend >= t.winnerMinSpend && purchases >= t.winnerMinPurchases) return "Strong Performer";
    return purchases >= t.minPurchasesForSignal ? "Promising" : "Early Testing";
  }
  if (purchases < t.minPurchasesForSignal && spend < t.winnerMinSpend) return "Early Testing";
  if (roas === null) return "Early Testing";
  if (roas < t.breakEvenRoas || roas < t.targetRoas * 0.75) return "Underperforming";
  return "Average";
}

/** Clicks but no conversions: strong hook, weak landing page / explanation / audience fit. */
export function isHighCtrLowConversion(m: DerivedMetrics, t: PerformanceThresholds): boolean {
  if (m.ctr === null || m.linkClicks === null) return false;
  if (m.linkClicks < t.minClicksForConversion) return false;
  // If purchases were never reported we cannot judge conversion; don't guess.
  if (m.conversionRate === null) return false;
  return m.ctr >= t.highCtr && m.conversionRate < t.lowConversionRate;
}

export function labelTone(label: PerformanceLabel): "good" | "warn" | "bad" | "neutral" | "info" {
  switch (label) {
    case "Strong Performer":
      return "good";
    case "Promising":
      return "info";
    case "High Spend, Low Return":
    case "Underperforming":
      return "bad";
    case "Early Testing":
    case "Average":
      return "warn";
    default:
      return "neutral";
  }
}
