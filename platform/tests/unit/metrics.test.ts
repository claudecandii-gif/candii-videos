import { describe, expect, it } from "vitest";
import { deriveMetrics, normaliseTotals, rowMetrics, safeDivide } from "@/lib/metrics";
import { DEFAULT_THRESHOLDS, isHighCtrLowConversion, performanceLabel } from "@/lib/labels";

const totals = (o: Record<string, unknown>) =>
  normaliseTotals({ rows_count: 1, days_with_spend: 1, ...o });

describe("safeDivide", () => {
  it("returns null on zero / missing denominators", () => {
    expect(safeDivide(10, 0)).toBeNull();
    expect(safeDivide(null, 5)).toBeNull();
    expect(safeDivide(5, undefined)).toBeNull();
    expect(safeDivide(0, 5)).toBe(0);
  });
});

describe("row formulas", () => {
  it("match the brief", () => {
    expect(rowMetrics.cpm(500, 100000)).toBe(5);
    expect(rowMetrics.ctr(150, 10000)).toBe(1.5);
    expect(rowMetrics.cpc(500, 250)).toBe(2);
    expect(rowMetrics.cpa(1000, 4)).toBe(250);
    expect(rowMetrics.roas(3000, 1000)).toBe(3);
    expect(rowMetrics.frequency(1200, 1000)).toBe(1.2);
    expect(rowMetrics.cpa(1000, 0)).toBeNull();
  });
});

describe("deriveMetrics", () => {
  it("parses PostgREST numeric strings and computes ratios from totals", () => {
    const m = deriveMetrics(totals({
      spend: "5000.00", impressions: "250000", link_clicks: "1600", ctr_impressions: "250000", cpc_spend: "5000",
      purchases: "15", cpa_spend: "5000", purchase_value: "7500", roas_spend: "5000",
    }));
    expect(m.roas).toBe(1.5);
    expect(m.cpa).toBeCloseTo(333.333, 2);
    expect(m.ctr).toBeCloseTo(0.64, 10);
    expect(m.cpm).toBe(20);
    expect(m.conversionRate).toBeCloseTo(0.9375, 10);
  });

  it("reports nothing (not zeros) when there is no data", () => {
    const m = deriveMetrics(normaliseTotals({}));
    expect(m.hasData).toBe(false);
    expect(m.spend).toBeNull();
    expect(m.roas).toBeNull();
  });

  it("spend with zero purchases has CPA N/A and ROAS 0", () => {
    const m = deriveMetrics(totals({ spend: 1000, impressions: 1000, purchases: 0, cpa_spend: 1000, purchase_value: 0, roas_spend: 1000 }));
    expect(m.cpa).toBeNull();
    expect(m.roas).toBe(0);
  });
});

describe("performance labels", () => {
  const t = DEFAULT_THRESHOLDS;
  const m = (spend: number, purchases: number, value: number, clicks = 0, impressions = 100000) =>
    deriveMetrics(totals({ spend, impressions, purchases, cpa_spend: spend, purchase_value: value, roas_spend: spend, link_clicks: clicks, ctr_impressions: impressions, cpc_spend: spend }));

  it("one lucky purchase with high ROAS is not a winner", () => {
    expect(performanceLabel(m(200, 1, 2000), t)).toBe("Insufficient Data");
    expect(performanceLabel(m(1500, 2, 6000), t)).toBe("Early Testing");
  });
  it("promising vs strong performer depends on volume", () => {
    expect(performanceLabel(m(2000, 5, 6000), t)).toBe("Promising");
    expect(performanceLabel(m(8000, 20, 24000), t)).toBe("Strong Performer");
  });
  it("flags high spend with low return", () => {
    expect(performanceLabel(m(9000, 4, 4000), t)).toBe("High Spend, Low Return");
    expect(performanceLabel(m(3000, 5, 3600), t)).toBe("Underperforming");
    expect(performanceLabel(m(3000, 5, 5400), t)).toBe("Average");
  });
  it("detects high CTR, low conversion only with enough clicks and reported purchases", () => {
    expect(isHighCtrLowConversion(m(3000, 1, 500, 2000), t)).toBe(true); // 2% CTR, 0.05% conv
    expect(isHighCtrLowConversion(m(3000, 1, 500, 50, 2000), t)).toBe(false); // too few clicks
    const noPurchases = deriveMetrics(totals({ spend: 3000, impressions: 100000, link_clicks: 2000, ctr_impressions: 100000 }));
    expect(isHighCtrLowConversion(noPurchases, t)).toBe(false);
  });
});
