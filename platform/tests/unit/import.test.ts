import { describe, expect, it } from "vitest";
import Papa from "papaparse";
import { autoMapHeaders, missingRequired, parseDate, parseMetaId, parseNumber, parseRows } from "@/lib/import/meta-report";
import { extractCreativeCode, formatCreativeCode, suggestedAdName } from "@/lib/creative-code";

// Shaped like an Ads Manager export with the Day breakdown (INR account).
const CSV = `Reporting starts,Reporting ends,Campaign name,Campaign ID,Ad set name,Ad set ID,Ad name,Ad ID,Ad delivery,Amount spent (INR),Impressions,Reach,Frequency,Link clicks,CTR (link click-through rate),CPC (cost per link click) (INR),"CPM (cost per 1,000 impressions) (INR)",Adds to cart,Checkouts initiated,Purchases,Purchases conversion value,Cost per purchase (INR),Purchase ROAS (return on ad spend),Quality ranking
2026-12-01,2026-12-01,Glow Testing,120210000000000001,Broad,120210000000000101,CND-GLO-001 | Doctor Explains Glow | Test 01,120210000000001001,active,"2,500.50",120000,90000,1.33,1200,1.00,2.08,20.84,40,20,12,"7,500.00",208.38,3.00,Average
2026-12-02,2026-12-02,Glow Testing,120210000000000001,Broad,120210000000000101,CND-GLO-001 | Doctor Explains Glow | Test 01,120210000000001001,active,1000,50000,45000,1.11,300,0.60,3.33,20,,,,,,,Average
,,,,,,,,,3500.50,170000,,,,,,,,,,,,,
`;

const parse = (csv: string) => Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });

describe("Meta report import", () => {
  it("recognises Ads Manager headers, including currency suffixes", () => {
    const { meta } = parse(CSV);
    const mapping = autoMapHeaders(meta.fields!);
    expect(mapping.spend).toBe("Amount spent (INR)");
    expect(mapping.cpm).toBe("CPM (cost per 1,000 impressions) (INR)");
    expect(mapping.meta_ad_id).toBe("Ad ID");
    expect(mapping.report_date).toBe("Reporting starts");
    expect(mapping.link_ctr).toBe("CTR (link click-through rate)");
    expect(missingRequired(mapping)).toEqual([]);
    expect(missingRequired({})).toContain("meta_ad_id");
  });

  it("parses rows, keeps IDs exact, treats blank counts as 0 and skips the total row", () => {
    const { data, meta } = parse(CSV);
    const res = parseRows(data, autoMapHeaders(meta.fields!), { headers: meta.fields });
    expect(res.errors).toEqual([]);
    expect(res.skipped).toHaveLength(1);
    expect(res.currency).toBe("INR");
    expect(res.rows).toHaveLength(2);
    const [a, b] = res.rows;
    expect(a.meta_ad_id).toBe("120210000000001001");
    expect(a.spend).toBe(2500.5);
    expect(a.purchase_conversion_value).toBe(7500);
    expect(a.effective_status).toBe("ACTIVE");
    expect(a.extra_metrics).toEqual({ "Quality ranking": "Average" });
    expect(b.purchases).toBe(0); // blank in a present column = zero
    expect(b.cost_per_purchase).toBeNull(); // ratios stay N/A
    expect(b.outbound_clicks).toBeNull(); // column absent = N/A
    expect(res.dateFrom).toBe("2026-12-01");
    expect(res.dateTo).toBe("2026-12-02");
  });

  it("rejects multi-day rows, extra breakdowns and Excel-rounded IDs", () => {
    const rows = [
      { "Reporting starts": "2026-12-01", "Reporting ends": "2026-12-07", "Ad ID": "120210000000001001", "Amount spent": "1", Impressions: "1" },
      { "Reporting starts": "2026-12-02", "Reporting ends": "2026-12-02", "Ad ID": "120210000000001001", "Amount spent": "1", Impressions: "1" },
      { "Reporting starts": "2026-12-02", "Reporting ends": "2026-12-02", "Ad ID": "120210000000001001", "Amount spent": "1", Impressions: "1" },
      { "Reporting starts": "2026-12-03", "Reporting ends": "2026-12-03", "Ad ID": "1.2021E+17", "Amount spent": "1", Impressions: "1" },
      { "Reporting starts": "2026-12-03", "Reporting ends": "2026-12-03", "Ad ID": "120210000000001002", "Amount spent": "abc", Impressions: "1" },
    ];
    const res = parseRows(rows, autoMapHeaders(Object.keys(rows[0])));
    expect(res.rows).toHaveLength(1);
    expect(res.errors.map((e) => e.row)).toEqual([1, 3, 4, 5]);
    expect(res.errors[0].message).toMatch(/Day/);
    expect(res.errors[1].message).toMatch(/breakdown/);
    expect(res.errors[2].message).toMatch(/rounded/);
    expect(res.errors[3].message).toMatch(/not a number/);
  });

  it("value parsers", () => {
    expect(parseNumber("₹1,234.50")).toBe(1234.5);
    expect(parseNumber("2.5%")).toBe(2.5);
    expect(parseNumber("3.10x")).toBe(3.1);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("—")).toBeNull();
    expect(parseNumber("12abc")).toBe("invalid");
    expect(parseDate("05/12/2026")).toBe("2026-12-05");
    expect(parseDate("05/12/2026", "MDY")).toBe("2026-05-12");
    expect(parseDate("2026-13-01")).toBe("invalid");
    expect(parseDate(new Date("2026-12-05T00:00:00Z"))).toBe("2026-12-05");
    expect(parseMetaId(120210000000001001)).toBe("rounded");
    expect(parseMetaId("'120210000000001001")).toBe("120210000000001001");
    expect(parseMetaId(12345)).toBe("12345");
  });
});

describe("creative codes", () => {
  it("are extracted from ad names", () => {
    expect(extractCreativeCode("CND-GLO-001 | Doctor Explains Glow | Test 01")).toBe("CND-GLO-001");
    expect(extractCreativeCode("relaunch cnd-chi-014 v2")).toBe("CND-CHI-014");
    expect(extractCreativeCode("CND–AOD–003 dash variant")).toBe("CND-AOD-003");
    expect(extractCreativeCode("Glow broad test")).toBeNull();
  });
  it("are formatted and suggested consistently", () => {
    expect(formatCreativeCode("glo", 7)).toBe("CND-GLO-007");
    expect(formatCreativeCode("CHI", 1234)).toBe("CND-CHI-1234");
    expect(suggestedAdName("CND-GLO-001", "Doctor Explains Glow", 3)).toBe("CND-GLO-001 | Doctor Explains Glow | Test 03");
  });
});
