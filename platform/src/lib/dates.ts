/** Date handling. The business runs on India time; Meta reports in the ad account's time zone. */
export const APP_TIME_ZONE = "Asia/Kolkata";

export type DatePreset =
  | "today" | "yesterday" | "last_7" | "last_14" | "last_30"
  | "this_month" | "last_month" | "lifetime" | "custom";

export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last_7", label: "Last 7 days" },
  { value: "last_14", label: "Last 14 days" },
  { value: "last_30", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "lifetime", label: "Lifetime" },
  { value: "custom", label: "Custom range" },
];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date (YYYY-MM-DD) in the app time zone. */
export function todayIso(now: Date = new Date(), timeZone = APP_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !ISO.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Inclusive number of calendar days between two ISO dates. */
export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso + "T00:00:00Z");
  const b = Date.parse(toIso + "T00:00:00Z");
  return Math.round((b - a) / 86_400_000);
}

export interface DateRange {
  preset: DatePreset;
  from: string | null; // null = unbounded (lifetime)
  to: string | null;
  label: string;
}

export function resolveDateRange(
  preset: string | undefined,
  opts: { from?: string; to?: string; today?: string } = {},
): DateRange {
  const today = opts.today ?? todayIso();
  const p = (DATE_PRESETS.find((x) => x.value === preset)?.value ?? "last_30") as DatePreset;
  const label = DATE_PRESETS.find((x) => x.value === p)!.label;
  const [y, m] = today.split("-").map(Number);
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  switch (p) {
    case "today":
      return { preset: p, from: today, to: today, label };
    case "yesterday": {
      const d = addDays(today, -1);
      return { preset: p, from: d, to: d, label };
    }
    case "last_7":
      return { preset: p, from: addDays(today, -6), to: today, label };
    case "last_14":
      return { preset: p, from: addDays(today, -13), to: today, label };
    case "last_30":
      return { preset: p, from: addDays(today, -29), to: today, label };
    case "this_month":
      return { preset: p, from: monthStart, to: today, label };
    case "last_month": {
      const lastDay = addDays(monthStart, -1);
      return { preset: p, from: lastDay.slice(0, 8) + "01", to: lastDay, label };
    }
    case "lifetime":
      return { preset: p, from: null, to: null, label };
    case "custom": {
      let from = isIsoDate(opts.from) ? opts.from : addDays(today, -29);
      let to = isIsoDate(opts.to) ? opts.to : today;
      if (from > to) [from, to] = [to, from];
      return { preset: p, from, to, label: `${from} → ${to}` };
    }
  }
}

/** Start of the ISO week (Monday) containing `iso`. */
export function weekStart(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}
