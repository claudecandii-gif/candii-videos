import { describe, expect, it } from "vitest";
import { classifyMetaError, insightToRow, pickAction, type MetaInsightRow } from "@/lib/meta/transform";

// Shape follows the Marketing API Insights reference (level=ad, time_increment=1).
const fixture: MetaInsightRow = {
  account_currency: "INR",
  campaign_id: "120210000000000001", campaign_name: "Glow Testing",
  adset_id: "120210000000000101", adset_name: "Broad",
  ad_id: "120210000000001001", ad_name: "CND-GLO-001 | Doctor Explains Glow | Test 01",
  date_start: "2026-12-01", date_stop: "2026-12-01",
  spend: "2500.5", impressions: "120000", reach: "90000", frequency: "1.333",
  inline_link_clicks: "1200", inline_link_click_ctr: "1", cost_per_inline_link_click: "2.08", cpm: "20.84",
  outbound_clicks: [{ action_type: "outbound_click", value: "1100" }],
  actions: [
    { action_type: "landing_page_view", value: "900" },
    { action_type: "omni_add_to_cart", value: "40" },
    { action_type: "add_to_cart", value: "40" },
    { action_type: "omni_purchase", value: "12" },
    { action_type: "purchase", value: "12" },
    { action_type: "offsite_conversion.fb_pixel_purchase", value: "12" },
  ],
  action_values: [
    { action_type: "omni_purchase", value: "7500" },
    { action_type: "offsite_conversion.fb_pixel_purchase", value: "7500" },
  ],
  purchase_roas: [{ action_type: "omni_purchase", value: "2.999" }],
};

describe("Meta insights transform", () => {
  it("maps fields and never sums overlapping purchase action types", () => {
    const r = insightToRow(fixture);
    expect(r.meta_ad_id).toBe("120210000000001001");
    expect(r.spend).toBe(2500.5);
    expect(r.purchases).toBe(12);
    expect(r.purchase_conversion_value).toBe(7500);
    expect(r.add_to_carts).toBe(40);
    expect(r.checkouts).toBe(0); // not in actions => zero events
    expect(r.outbound_clicks).toBe(1100);
    expect(r.landing_page_views).toBe(900);
    expect(r.cost_per_purchase).toBeCloseTo(208.375, 3);
  });
  it("handles no actions at all", () => {
    const r = insightToRow({ ad_id: "1234", date_start: "2026-12-01", date_stop: "2026-12-01", spend: "10", impressions: "100" });
    expect(r.purchases).toBe(0);
    expect(r.cost_per_purchase).toBeNull();
    expect(r.purchase_roas).toBeNull();
  });
  it("pickAction priority", () => {
    expect(pickAction([{ action_type: "purchase", value: "3" }], ["omni_purchase", "purchase"])).toBe(3);
    expect(pickAction(undefined, ["x"])).toBe(0);
  });
  it("classifies errors", () => {
    expect(classifyMetaError(190)).toBe("auth");
    expect(classifyMetaError(17)).toBe("rate_limit");
    expect(classifyMetaError(200)).toBe("permission");
    expect(classifyMetaError(1)).toBe("other");
  });
});
