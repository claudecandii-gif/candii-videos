# Architecture

## Overview

```
Browser ──► Next.js on Vercel (server components + server actions)
              │  user session (anon key + RLS)        ─► Supabase Postgres
              │  service role (server only)           ─► invitations, Meta sync
              │  signed URLs (1 h)                    ─► Supabase Storage (private)
              └─ /api/meta/sync, /api/meta/cron       ─► graph.facebook.com (server only)
Browser ──► Supabase Storage (TUS resumable upload, user's own JWT, 6 MB chunks)
```

- Videos upload **straight from the browser to Supabase Storage** with resumable (TUS) uploads, so multi-GB files never pass through Vercel's request limits and survive flaky connections. The browser also grabs a thumbnail frame, the duration and the resolution, then the server action `createCreative` checks the object exists and creates the record.
- Both storage buckets are **private**. Videos and thumbnails reach the browser only as short-lived signed URLs.
- Every permission rule is enforced **in Postgres** (RLS policies, `security definer` functions with role checks, guard triggers). The UI hides what a role cannot do, but the database is the authority.
- The Meta token, app secret, service-role key and cron secret exist only in server code (`server-only` modules, never `NEXT_PUBLIC_`).

## Data model

| Table | Purpose |
|---|---|
| `profiles` | one per auth user. `role` ∈ admin, creative, ads_manager. NULL = no access yet |
| `invitations` | e-mail → role. Applied when that person first signs in |
| `products` | GLO, CHI, AOD (+ admin-added). Holds `next_number`, the Creative ID counter |
| `creative_angles` | managed list of angles |
| `creatives` | one row per video. `creative_code` (CND-GLO-001) is assigned by trigger and immutable |
| `campaigns`, `adsets`, `ads` | Meta objects keyed by Meta's numeric ID (stored as text, never as float) |
| `deployments` | one row per use of a creative in a Meta ad. Unique (creative, ad). `deployment_number` 1, 2, 3… per creative |
| `deployment_active_periods` | each active stretch of a deployment. Pause/resume adds periods to the **same** deployment. A GiST constraint forbids overlapping periods |
| `daily_performance` | one row per **date × Meta Ad ID × reporting scope**. Spend and impressions are required; every other metric is nullable (NULL = not reported) |
| `import_logs`, `sync_logs` | every CSV/XLSX import (original file kept in the `imports` bucket) and every Meta sync |
| `creative_notes` | dated notes, optionally tied to a deployment |
| `app_settings` | report thresholds |
| `activity_log` | who did what, written by triggers |

Migrations live in `supabase/migrations`, in order.

### Video links

A creative's video is either **uploaded** (`video_storage_path`, private bucket) or **linked** (`video_url`, e.g. a Google Drive or Canva share link). Exactly one is set (check constraint). Links keep big masters out of the storage quota on the free plan. Only an optional preview image (~50 KB, made in the browser from a local copy that is never uploaded) is stored. Drive and Canva links play inline (Drive `/preview`, Canva `?embed`), other links open in a new tab. A link can be corrected later, but an upload can't be swapped for a link or the other way round.

### Creative IDs

`CND-<PRODUCT CODE>-<NNN>`, numbered per product. The trigger takes a row lock on the product (`UPDATE … RETURNING next_number`), so concurrent uploads never get the same number (covered by a test that runs 8 uploads in parallel). Numbers are never reused, even after archiving. Past 999 the number simply grows to 4 digits.

### Attribution: how performance reaches a creative

`daily_performance` is keyed by Meta Ad ID, **not** by creative. It reaches a creative through `deployments` (the `attributed_performance` view). Consequences:

- Mapping an unmatched ad later attributes **all** its history, with no data copying.
- A row is counted **once per creative**, however many deployments or campaigns it touches (`DISTINCT ON`).
- An ad mapped to two creatives (e.g. a carousel) counts fully for each of them in per-creative views. Product and account totals use the ad-level rows directly, so they never double count. This is intentional and documented in the UI. Mapping a carousel to only its lead creative is the clean option.

## Metric definitions

All ratios are calculated **from totals**, never averaged from daily ratios (`performance_rollup()` in SQL, `deriveMetrics()` in `src/lib/metrics.ts`).

| Metric | Formula | Notes |
|---|---|---|
| Spend, impressions, clicks, purchases, value | sums | |
| ROAS | Σ purchase value ÷ Σ spend | only over days where value was reported |
| CPA | Σ spend ÷ Σ purchases | N/A when purchases = 0 |
| CTR (link) | Σ link clicks ÷ Σ impressions × 100 | link CTR, not "all clicks" |
| CPC (link) | Σ spend ÷ Σ link clicks | |
| CPM | Σ spend ÷ Σ impressions × 1000 | |
| Reach | Σ daily reach | **Not unique people.** Meta does not allow adding reach across days. Labelled as such |
| Days live | number of distinct calendar days covered by any active period of any deployment (IST) | two overlapping tests count each day once. "Deployment-days" shows the sum |
| Times tested | number of deployments | 3 ads in one campaign = 3 tests, 1 campaign |

Each ratio is paired with the denominator from the **same** rows (e.g. ROAS uses only spend from rows that reported purchase value), so a missing column never distorts a ratio.

### N/A versus 0

- A column **absent** from an import, or a metric Meta did not return, is stored as NULL and shown as **N/A**.
- A **blank cell** in a column that is present is treated as 0 for additive metrics (Meta leaves cells blank on days with no conversions).
- A creative with no data shows "Not tested yet" / "No performance data yet". Never ₹0.

### Performance labels

`performanceLabel()` in `src/lib/labels.ts` uses lifetime data and the thresholds in Settings: Not Tested, Insufficient Data, Early Testing, Promising, Strong Performer, Average, Underperforming, High Spend Low Return. A high ROAS from small spend or a single purchase is never called a winner. Labels are signals. The creative's **status** (Winner, Underperforming, Failed…) is always set by a person.

"High CTR, low conversion" requires purchases to have been reported. If the export had no purchase column, the creative is not flagged.

### Never Tested

A creative with **zero deployments** that is not Failed or Archived.

### Creative status automation

When a deployment becomes active, a Received/Approved/Paused creative becomes **Live**. When its last active deployment stops, it becomes **Paused**. Statuses a person chose (Winner, Underperforming, Failed, Archived) are never overwritten.

## Imports

`/performance/import`: upload → map columns (auto-detected from Meta's export headers) → validate → match ads → import.

- Requires daily rows: export from Ads Manager with **Breakdown → By time → Day** and **Ad** level. Rows covering several days are rejected with a clear message.
- Meta Ad IDs that Excel rounded to scientific notation (`1.2021E+17`) are rejected. Export as CSV or format the column as text.
- Total/summary rows without an Ad ID are skipped.
- Upsert is idempotent: re-importing the same file reports *unchanged* rows. A corrected file reports *updated* rows. Nothing is ever double counted.
- The original file is stored in the `imports` bucket and linked from the import log.

## Shopify vs Meta

Purchases and revenue are **Meta-reported** (attributed by Meta's pixel/CAPI and attribution window). They will not equal Shopify orders. The UI labels them "Meta-reported".

## Security notes

- Creative Team users cannot read spend or performance tables at all (RLS), not just in the UI.
- Uninvited sign-ins get a profile with no role and see nothing.
- `/api/meta/cron` compares the bearer secret in constant time and refuses secrets shorter than 16 characters.
- Storage paths are checked server-side (`<creative uuid>/video.<ext>`) before a record is created.
