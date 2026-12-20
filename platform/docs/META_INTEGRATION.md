# Meta Marketing API integration

> **Status: built and unit-tested, NOT yet tested against a live Meta ad account.**
> The development environment had no Meta credentials and could not reach graph.facebook.com.
> Run **Settings → Meta → Test connection**, then **Sync now**, once the credentials below are in place, and check the sync log before you rely on it.
> Until then, use **Daily Performance → Import Meta report** (CSV/XLSX export). That path is fully tested.

## What you need

1. **A Meta app** (developers.facebook.com → My Apps → Create app → type *Business*), linked to Candii's Business Manager. Note its **App secret** (App settings → Basic).
2. **A system user** in Business Manager (Business settings → Users → System users → Add; role *Employee* is enough).
3. **Assign the ad account** to that system user (Add assets → Ad accounts → Candii ad account → *View performance*).
4. **Generate a token** for the system user: select your app, permission **`ads_read`** only, expiry *Never*. This app only reads data. It never creates, edits or pauses ads.
5. **The ad account ID** (Ads Manager URL `act=1234567890`, or Business settings → Ad accounts).

Set these as environment variables in Vercel (never in code, never in the browser):

| Variable | Value |
|---|---|
| `META_ACCESS_TOKEN` | the system-user token |
| `META_AD_ACCOUNT_ID` | `act_1234567890` (the `act_` prefix is optional) |
| `META_APP_SECRET` | app secret. Every request then carries `appsecret_proof` |
| `META_API_VERSION` | optional, default `v23.0` |
| `CRON_SECRET` | random string ≥ 16 chars for the daily scheduled sync |

## What a sync does

1. Reads the account (name, currency, time zone) to verify the token.
2. Reads campaigns, ad sets and ads (`id, name, status, effective_status`) and upserts them by Meta ID.
3. Reads daily ad-level insights: `act_<id>/insights?level=ad&time_increment=1&time_range=…`. Default window: the **last 7 days**, because Meta revises recent days (late attribution). Re-syncing a day **updates** that day's row (unique on date + Meta Ad ID + scope) and never adds a duplicate.
4. Purchases and purchase value come from **one** action type, chosen in this order: `omni_purchase` → `purchase` → `offsite_conversion.fb_pixel_purchase`. They are never summed, because Meta reports the same purchase under several action types.
5. Auto-matches new ads to creatives when the ad name contains a Creative ID (`CND-GLO-001 | Doctor Explains Glow | Test 01`). Ads without one appear under **Daily Performance → Unmatched ads** for manual mapping.
6. Mirrors Meta delivery status onto deployments (active ↔ paused) through the same function the UI uses, so pause/resume history stays consistent.
7. Writes a row to `sync_logs` (shown under Daily Performance → Sync history and Settings), with counts and any error. Tokens are stripped from stored error messages.

Rate limits (error codes 4, 17, 32, 613, 80004) are retried with back-off. An expired or revoked token (code 190) fails the sync with a clear message.

## Triggers

- **Sync now**: Settings or Daily Performance, Admin and Ads Manager only (`POST /api/meta/sync`).
- **Backfill**: same endpoint with `{"action":"backfill","from":"2026-10-01","to":"2026-11-30"}`. Run it in month-sized ranges.
- **Daily**: `vercel.json` runs `GET /api/meta/cron` at 01:30 UTC (07:00 IST). It requires `Authorization: Bearer $CRON_SECRET`, which Vercel adds automatically when `CRON_SECRET` is set.

## Naming convention for ads

Put the Creative ID at the start of every Meta ad name. The deployment form suggests the name for you:

```
CND-GLO-001 | Doctor Explains Glow | Test 01
```

En dashes and em dashes in the code are tolerated. Carousel/multi-video ads count fully towards the single creative they are mapped to (see ARCHITECTURE.md → Attribution).
