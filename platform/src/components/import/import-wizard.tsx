"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import { CheckCircle2, FileSpreadsheet, UploadCloud } from "lucide-react";
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, Select, Table, Td, Th, cn } from "../ui";
import {
  ALL_FIELDS, FIELD_INFO, autoMapHeaders, missingRequired, parseRows,
  type ColumnMapping, type DateOrder, type ImportField, type ParseResult,
} from "@/lib/import/meta-report";
import { attachImportFile, finishImport, importChunk, mapAdToCreative, previewAdMatches, startImport } from "@/app/(app)/performance/actions";
import { createClient } from "@/lib/supabase/browser";
import * as f from "@/lib/format";

type Step = "file" | "map" | "preview" | "match" | "importing" | "done";
type Match = Awaited<ReturnType<typeof previewAdMatches>>["results"][number];

const CHUNK = 500;

async function readFile(file: File): Promise<{ headers: string[]; records: Record<string, unknown>[] }> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "xlsx" || ext === "xls") {
    const { readSheet } = await import("read-excel-file/browser");
    // Keep long numbers (Meta IDs) as exact strings instead of lossy JS numbers.
    const rows = (await readSheet(file, {
      parseNumber: (s: string) => (/^\d{16,}$/.test(s) || /e/i.test(s) ? s : Number(s)),
    })) as unknown[][];
    const headerIdx = rows.findIndex((r) => r.filter((c) => c !== null && String(c).trim() !== "").length >= 3);
    if (headerIdx < 0) throw new Error("No header row found");
    const headers = rows[headerIdx].map((h, i) => (h === null ? `Column ${i + 1}` : String(h).trim()));
    const records = rows.slice(headerIdx + 1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? null])));
    return { headers, records };
  }
  const text = await file.text();
  const res = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
  if (res.errors.length && !res.data.length) throw new Error(res.errors[0].message);
  return { headers: res.meta.fields ?? [], records: res.data };
}

export function ImportWizard({ creatives }: { creatives: { id: string; creative_code: string; name: string }[] }) {
  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [records, setRecords] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [dateOrder, setDateOrder] = useState<DateOrder>("DMY");
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<{ inserted: number; updated: number; unchanged: number; failed: number; matched: number; mapped: number; mapErrors: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed: ParseResult | null = useMemo(
    () => (step === "preview" || step === "match" || step === "importing" ? parseRows(records, mapping, { dateOrder, headers }) : null),
    [step, records, mapping, dateOrder, headers],
  );
  const missing = missingRequired(mapping);

  async function onFile(fl: File | undefined) {
    if (!fl) return;
    setError(null);
    if (fl.size > 100 * 1024 * 1024) return setError("Files are limited to 100 MB");
    try {
      const { headers, records } = await readFile(fl);
      if (!records.length) return setError("The file has no data rows");
      setFile(fl);
      setHeaders(headers);
      setRecords(records);
      setMapping(autoMapHeaders(headers));
      setStep("map");
    } catch (e) {
      setError(`Could not read the file: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function toMatch() {
    if (!parsed) return;
    setBusy(true);
    const ads = parsed.rows.map((r) => ({ meta_ad_id: r.meta_ad_id, ad_name: r.ad_name }));
    const res = await previewAdMatches(ads);
    setBusy(false);
    if (res.error) return setError(res.error);
    setMatches(res.results);
    setStep("match");
  }

  async function runImport() {
    if (!parsed || !file) return;
    setStep("importing");
    setError(null);
    setProgress(0);
    const start = await startImport(file.name, records.length, mapping as Record<string, string>);
    if (!start.ok) {
      setStep("match");
      return setError(start.error);
    }
    const importId = start.data!.id;
    // keep the original file for auditing (best effort)
    const path = `${importId}/${file.name.replace(/[^\w.\- ]+/g, "_")}`;
    const up = await createClient().storage.from("imports").upload(path, file, { contentType: file.type || "text/csv", upsert: false });
    if (!up.error) await attachImportFile(importId, path);

    const totals = { inserted: 0, updated: 0, unchanged: 0 };
    let aborted: string | undefined;
    for (let i = 0; i < parsed.rows.length; i += CHUNK) {
      const r = await importChunk(importId, parsed.rows.slice(i, i + CHUNK));
      if (!r.ok) {
        aborted = `Stopped at row ${i + 1}: ${r.error}`;
        break;
      }
      totals.inserted += r.data!.inserted;
      totals.updated += r.data!.updated;
      totals.unchanged += r.data!.unchanged;
      setProgress(Math.round(((i + CHUNK) / parsed.rows.length) * 100));
    }
    const fin = await finishImport(importId, { ...totals, failed: parsed.errors.length, errors: parsed.errors, aborted });

    let mapped = 0;
    const mapErrors: string[] = [];
    if (!aborted) {
      for (const [adId, creativeId] of Object.entries(manual)) {
        if (!creativeId) continue;
        const m = await mapAdToCreative(adId, creativeId);
        if (m.ok) mapped++;
        else mapErrors.push(`Ad ${adId}: ${m.error}`);
      }
    }
    if (aborted) setError(aborted);
    setSummary({ ...totals, failed: parsed.errors.length, matched: fin.ok ? fin.data!.matched : 0, mapped, mapErrors });
    setStep("done");
  }

  const steps: { key: Step; label: string }[] = [
    { key: "file", label: "Upload" },
    { key: "map", label: "Columns" },
    { key: "preview", label: "Validate" },
    { key: "match", label: "Match ads" },
    { key: "done", label: "Import" },
  ];
  const stepIdx = steps.findIndex((s) => s.key === (step === "importing" ? "done" : step));

  return (
    <div className="space-y-5">
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s.key} className={cn("flex items-center gap-2 rounded-full px-3 py-1", i === stepIdx ? "bg-ink text-white" : i < stepIdx ? "bg-good-soft text-good" : "bg-line-2 text-ink-3")}>
            <span className="tabular">{i + 1}</span> {s.label}
          </li>
        ))}
      </ol>
      {error && <Alert tone="bad">{error}</Alert>}

      {step === "file" && (
        <Card className="p-6">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line px-6 py-14 text-center hover:border-ink-3">
            <UploadCloud className="size-10 text-ink-3" aria-hidden />
            <span className="mt-3 font-medium">Choose a Meta Ads Manager export (CSV or XLSX)</span>
            <span className="mt-1 text-sm text-ink-3">Up to 100 MB</span>
            <input type="file" accept=".csv,.xlsx,.xls,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
          <div className="mt-6 grid gap-4 text-sm text-ink-2 md:grid-cols-2">
            <div>
              <p className="font-semibold text-ink">How to export from Ads Manager</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Open the <strong>Ads</strong> tab and pick the date range.</li>
                <li>Breakdown → By time → <strong>Day</strong> (no other breakdowns).</li>
                <li>Columns → Customise → add <strong>Ad ID</strong>, <strong>Ad set ID</strong> and <strong>Campaign ID</strong>.</li>
                <li>Include Amount spent, Impressions, Reach, Link clicks, Adds to cart, Checkouts initiated, Purchases, Purchases conversion value.</li>
                <li>Reports → Export table data → <strong>.csv</strong> (CSV keeps the long IDs exact).</li>
              </ol>
            </div>
            <div>
              <p className="font-semibold text-ink">What happens to duplicates</p>
              <p className="mt-2">Each row is stored once per <em>date + Meta Ad ID</em>. Importing the same report again changes nothing; a newer export with corrected numbers (Meta attribution updates) replaces the old values instead of adding to them.</p>
            </div>
          </div>
        </Card>
      )}

      {step === "map" && (
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><FileSpreadsheet className="size-4" /> {file?.name}</span>}
            subtitle={`${records.length} rows · ${headers.length} columns. Columns were matched automatically — check and adjust.`}
          />
          <div className="grid gap-x-6 gap-y-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
            {ALL_FIELDS.map((field) => (
              <label key={field} className="text-sm">
                <span className="mb-1 block font-medium">
                  {FIELD_INFO[field].label} {FIELD_INFO[field].required && <span className="text-bad">*</span>}
                </span>
                <Select
                  value={mapping[field] ?? ""}
                  onChange={(e) => setMapping({ ...mapping, [field]: e.target.value || undefined })}
                  className={cn(FIELD_INFO[field].required && !mapping[field] && "border-bad")}
                >
                  <option value="">— not in this file (N/A) —</option>
                  {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </Select>
              </label>
            ))}
            <label className="text-sm">
              <span className="mb-1 block font-medium">Date format for dd/mm style dates</span>
              <Select value={dateOrder} onChange={(e) => setDateOrder(e.target.value as DateOrder)}>
                <option value="DMY">Day/Month/Year (India)</option>
                <option value="MDY">Month/Day/Year (US)</option>
              </Select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line-2 px-5 py-4">
            {missing.length > 0 && <p className="text-sm text-bad">Required: {missing.map((m) => FIELD_INFO[m as ImportField].label).join(", ")}</p>}
            <Button variant="ghost" onClick={() => setStep("file")}>Back</Button>
            <Button className="ml-auto" disabled={missing.length > 0} onClick={() => setStep("preview")}>Validate rows</Button>
          </div>
        </Card>
      )}

      {step === "preview" && parsed && (
        <Card>
          <CardHeader title="Validation" subtitle={`${parsed.dateFrom ? `${f.date(parsed.dateFrom)} – ${f.date(parsed.dateTo)}` : ""} · currency ${parsed.currency}`} />
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
            <div className="rounded-lg bg-good-soft p-3"><p className="text-xs text-good">Valid rows</p><p className="text-xl font-semibold tabular">{parsed.rows.length}</p></div>
            <div className="rounded-lg bg-bad-soft p-3"><p className="text-xs text-bad">Rows with errors</p><p className="text-xl font-semibold tabular">{parsed.errors.length}</p></div>
            <div className="rounded-lg bg-line-2 p-3"><p className="text-xs text-ink-2">Skipped (totals/blank)</p><p className="text-xl font-semibold tabular">{parsed.skipped.length}</p></div>
            <div className="rounded-lg bg-line-2 p-3"><p className="text-xs text-ink-2">Spend in valid rows</p><p className="text-xl font-semibold tabular">{f.money(parsed.rows.reduce((s, r) => s + r.spend, 0))}</p></div>
          </div>
          {parsed.errors.length > 0 && (
            <div className="px-5 pb-4">
              <p className="mb-2 text-sm font-medium">Errors (these rows will not be imported)</p>
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-bad-soft p-3 text-sm text-bad">
                {parsed.errors.slice(0, 200).map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}
              </ul>
            </div>
          )}
          <div className="border-t border-line-2">
            <p className="px-5 pt-4 text-sm font-medium">Preview (first 10 rows)</p>
            <Table>
              <thead><tr><Th>Date</Th><Th>Ad</Th><Th align="right">Spend</Th><Th align="right">Impr.</Th><Th align="right">Link clicks</Th><Th align="right">Purchases</Th><Th align="right">Value</Th></tr></thead>
              <tbody>
                {parsed.rows.slice(0, 10).map((r) => (
                  <tr key={r.report_date + r.meta_ad_id}>
                    <Td className="whitespace-nowrap">{r.report_date}</Td>
                    <Td><span className="block max-w-72 truncate">{r.ad_name ?? "—"}</span><span className="font-mono text-xs text-ink-3">{r.meta_ad_id}</span></Td>
                    <Td align="right">{f.money(r.spend, true)}</Td>
                    <Td align="right">{f.count(r.impressions)}</Td>
                    <Td align="right">{f.count(r.link_clicks)}</Td>
                    <Td align="right">{f.count(r.purchases)}</Td>
                    <Td align="right">{f.money(r.purchase_conversion_value, true)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <div className="flex gap-3 border-t border-line-2 px-5 py-4">
            <Button variant="ghost" onClick={() => setStep("map")}>Back</Button>
            <Button className="ml-auto" disabled={!parsed.rows.length || busy} onClick={() => void toMatch()}>{busy ? "Checking ads…" : "Continue"}</Button>
          </div>
        </Card>
      )}

      {step === "match" && parsed && (
        <Card>
          <CardHeader title="Match Meta ads to creatives" subtitle="Ads already linked or named with a Creative ID attach automatically. Pick a creative for the rest now, or later under Unmatched ads." />
          <Table>
            <thead><tr><Th>Meta ad</Th><Th>Match</Th><Th>Creative</Th></tr></thead>
            <tbody>
              {matches.map((m) => (
                <tr key={m.meta_ad_id}>
                  <Td><span className="block max-w-80 truncate">{m.ad_name ?? "—"}</span><span className="font-mono text-xs text-ink-3">{m.meta_ad_id}</span></Td>
                  <Td>
                    {m.status === "linked" && <Badge tone="good">Already linked</Badge>}
                    {m.status === "by_name" && <Badge tone="good">Creative ID in name</Badge>}
                    {m.status === "unknown_code" && <Badge tone="warn">Unknown ID {m.creative}</Badge>}
                    {m.status === "unmatched" && <Badge tone="warn">Unmatched</Badge>}
                  </Td>
                  <Td className="min-w-64">
                    {m.status === "linked" || m.status === "by_name" ? (
                      <span className="text-sm">{m.creative}</span>
                    ) : (
                      <Select value={manual[m.meta_ad_id] ?? ""} onChange={(e) => setManual({ ...manual, [m.meta_ad_id]: e.target.value })} className="h-9" aria-label={`Creative for ad ${m.meta_ad_id}`}>
                        <option value="">Leave unmatched for now</option>
                        {creatives.map((c) => <option key={c.id} value={c.id}>{c.creative_code} — {c.name}</option>)}
                      </Select>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="flex gap-3 border-t border-line-2 px-5 py-4">
            <Button variant="ghost" onClick={() => setStep("preview")}>Back</Button>
            <Button className="ml-auto" onClick={() => void runImport()}>Import {parsed.rows.length} rows</Button>
          </div>
        </Card>
      )}

      {step === "importing" && (
        <Card className="p-8">
          <p className="font-medium">Importing…</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-info-soft" role="progressbar" aria-valuenow={Math.min(progress, 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.min(progress, 100)}%` }} />
          </div>
          <p className="mt-2 text-sm text-ink-3">Keep this page open.</p>
        </Card>
      )}

      {step === "done" && summary && (
        <Card className="p-6">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-6 text-good" aria-hidden />
            <h2 className="text-lg font-semibold">{error ? "Import stopped" : "Import complete"}</h2>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["New rows", summary.inserted],
              ["Updated (corrected)", summary.updated],
              ["Unchanged duplicates", summary.unchanged],
              ["Failed rows", summary.failed],
              ["Ads matched by name", summary.matched],
              ["Ads mapped manually", summary.mapped],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-lg bg-plane p-3"><dt className="text-xs text-ink-2">{k}</dt><dd className="text-xl font-semibold tabular">{v}</dd></div>
            ))}
          </dl>
          {summary.mapErrors.length > 0 && <Alert tone="warn" className="mt-4" title="Some ads could not be mapped">{summary.mapErrors.join("; ")}</Alert>}
          <div className="mt-6 flex flex-wrap gap-2">
            <ButtonLink href="/performance">View daily performance</ButtonLink>
            <ButtonLink href="/performance/unmatched" variant="secondary">Unmatched ads</ButtonLink>
            <Button variant="ghost" onClick={() => { setStep("file"); setSummary(null); setError(null); setManual({}); }}>Import another file</Button>
          </div>
          <p className="mt-4 text-xs text-ink-3">The original file and this summary are kept in the import log (<Link href="/performance?tab=imports" className="underline">view</Link>).</p>
        </Card>
      )}
    </div>
  );
}
