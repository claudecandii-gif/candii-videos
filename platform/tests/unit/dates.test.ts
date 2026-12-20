import { describe, expect, it } from "vitest";
import { daysBetween, isIsoDate, resolveDateRange, todayIso, weekStart } from "@/lib/dates";

describe("date ranges", () => {
  const today = "2026-12-20";
  it("resolves presets inclusively", () => {
    expect(resolveDateRange("today", { today })).toMatchObject({ from: today, to: today });
    expect(resolveDateRange("yesterday", { today })).toMatchObject({ from: "2026-12-19", to: "2026-12-19" });
    expect(resolveDateRange("last_7", { today })).toMatchObject({ from: "2026-12-14", to: today });
    expect(resolveDateRange("last_30", { today })).toMatchObject({ from: "2026-11-21", to: today });
    expect(resolveDateRange("this_month", { today })).toMatchObject({ from: "2026-12-01", to: today });
    expect(resolveDateRange("last_month", { today })).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolveDateRange("last_month", { today: "2026-03-05" })).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(resolveDateRange("lifetime", { today })).toMatchObject({ from: null, to: null });
  });
  it("validates and orders custom ranges", () => {
    expect(resolveDateRange("custom", { today, from: "2026-12-10", to: "2026-12-01" })).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
    expect(resolveDateRange("custom", { today, from: "2026-02-30", to: "x" })).toMatchObject({ from: "2026-11-21", to: today });
    expect(resolveDateRange("bogus", { today }).preset).toBe("last_30");
  });
  it("uses India time for today", () => {
    expect(todayIso(new Date("2026-12-20T19:00:00Z"))).toBe("2026-12-21");
  });
  it("helpers", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(daysBetween("2026-12-01", "2026-12-20")).toBe(19);
    expect(weekStart("2026-12-20")).toBe("2026-12-14");
  });
});
