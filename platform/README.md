# Candii Creative Intelligence & Meta Ads Platform

Internal web app for Candii (Glow · Chill · Anti-Odour). It tracks every video creative from the day it arrives, through every Meta ad it is used in, to the daily performance of those ads.

```
CREATIVE (one record per video, ID CND-GLO-001)
  └─ DEPLOYMENT (each use in a Meta ad: Test 1, Test 2, …)
       └─ DAILY PERFORMANCE (date × Meta Ad ID, from CSV/XLSX import or the Meta API)
```

Stack: Next.js 15 (App Router, server actions) · TypeScript · Tailwind v4 · Supabase (Postgres + RLS, Auth, Storage) · Recharts · Vercel.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (data model, metric definitions, data-integrity rules) and [docs/META_INTEGRATION.md](docs/META_INTEGRATION.md) (Meta API set-up).

## What you need

| Item | Where to get it | Required? |
|---|---|---|
| Supabase project URL + anon key + service_role key | supabase.com → New project → Project Settings → API | Yes |
| Supabase **Pro** plan (or higher) | Needed for video **uploads** over 50 MB (free plan: 50 MB per file, 1 GB in total). Not needed if big videos are added as **Google Drive / Canva links** | Optional |
| Vercel account | vercel.com, import this repository | For hosting |
| Meta system-user token (`ads_read`) + ad account ID | See docs/META_INTEGRATION.md | Optional. CSV/XLSX import works without it |
| `CRON_SECRET` | Any random string ≥ 16 chars | Only for the daily automatic sync |

All variables are documented in [.env.example](.env.example).

## Deploy (Supabase + Vercel)

1. **Create the Supabase project** (region: Mumbai `ap-south-1` is closest to the team).
2. **Apply the database migrations** from this folder:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push            # runs supabase/migrations/*.sql
   ```
   This creates every table, security policy, function, the `creatives` and `imports` storage buckets, the three products (GLO, CHI, AOD), the default angles and the default report thresholds.
3. **Raise the upload limit.** Supabase dashboard → Storage → Settings → *Upload file size limit*: set it to at least the size of your largest master video (the `creatives` bucket itself allows 5 GB).
4. **Auth settings.** Supabase dashboard → Authentication → URL Configuration: set *Site URL* to your Vercel URL and add `https://<your-domain>/auth/callback` to *Redirect URLs*. Turn off public sign-ups if you like: the app only grants access to invited people anyway.
5. **Deploy to Vercel.** Import the repository, set **Root Directory = `platform`**, add the environment variables from `.env.example`, deploy.
6. **First login = Admin.** The first account ever created becomes Admin. Sign up via the login page with a magic link (or create the user in Supabase → Authentication → Add user), then invite the team from **Settings → Team**. Anyone who signs in without an invitation sees a "waiting for access" page and no data.
7. Optional: connect Meta (docs/META_INTEGRATION.md). `vercel.json` schedules `/api/meta/cron` daily at 07:00 IST.

## Local development

Requires Node 20+ and Docker.

```bash
cd platform
npm install
npx supabase start          # local Postgres, Auth, Storage, mail catcher on :54324
cp .env.example .env.local  # fill in the URL and keys printed by `supabase status`
npm run dev                 # http://localhost:3000
```

`npx supabase db reset` re-creates the local database from the migrations (deletes local data).

## Tests

```bash
npm test             # unit tests: metric maths, date handling, CSV parsing, Meta transforms
npm run typecheck
npm run lint
# database tests: need an empty, disposable Postgres 15+ (NOT a Supabase project; they install a stub auth schema)
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm run test:db
```

The database tests (25) run the real migrations and check the rules that matter most: sequential and concurrent-safe Creative IDs, role permissions, no double counting across ads/campaigns/re-imports, weighted ROAS/CPA/CTR, pause/resume periods and days live, unmatched-ad mapping, N/A for missing metrics.

## Roles

| | Admin | Ads Manager | Creative Team |
|---|---|---|---|
| Upload creatives, edit metadata, add notes | ✓ | ✓ | ✓ (own uploads) |
| Change creative status | ✓ | ✓ | review statuses only |
| Add/manage deployments | ✓ | ✓ | – |
| See spend, ROAS, performance, reports | ✓ | ✓ | – |
| Import Meta reports, run Meta sync, map ads | ✓ | ✓ | – |
| Team, products, angles, thresholds | ✓ | – | – |

These are enforced in the database (row-level security and triggers), not only in the UI.
