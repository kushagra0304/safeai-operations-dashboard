# SafeAI Operations Dashboard

A morning overview of service reliability, traffic, and spend. Built with Codex using Next.js, TypeScript, and Recharts, from the supplied October 2026 assessment dataset.

**[Live dashboard](https://safeai-operations-dashboard.vercel.app)** · [GitHub repository](https://github.com/kushagra0304/safeai-operations-dashboard)

## Run

Use **Node.js 22.12+ or 24+** and npm (verified locally with Node 24.19.0).

```sh
npm install && npm run dev
```

Open [the dashboard](http://127.0.0.1:3000). No environment variables, API keys, database, or account setup are required. The data is bundled locally. Google Fonts enhance the typography when available; system fonts are the fallback.

For a production server: `npm run build && npm run start`. The lockfile is included; use `npm ci` for reproducible dependency installation.

## What to look at

- Three headline metrics: error rate, requests, and USD cost for the selected service and inclusive date range.
- A warning about `search`: the error rate increases from approximately **0.84% on Oct 17–23 to 2.70% on Oct 24–30**.
- A trend chart with error-rate, request, and cost tabs. Hover for exact values and reporting coverage, or open the daily-values table for keyboard/touch access.
- A sortable service table with latest available daily p95 and its date. Clicking a service or the warning's “View service” button applies the global service filter.
- “Search table” narrows only table rows; it does not change headline metrics or warnings. Reset restores the full dataset and default sort/chart.
- Expand “About this data” for the cleanup decisions and known gaps.

## Data decisions

The original `data/service-usage.json` is preserved byte-for-byte (241 entries). Cleanup happens in memory in `lib/usage.ts`, never by changing the source file:

1. Exclude the single disputed uppercase `Payments-API` record on October 19. This is an explicit assessment interpretation, not proof that it is invalid or interchangeable with the lowercase service.
2. Remove exact duplicate records using every field in a fixed-order fingerprint. For this dataset, that removes one copy of the identical `payments-api` October 12 record. Different records are not merged merely because they share a service and date.
3. Lowercase remaining service names.

The result is **239 records across eight services**, with one absent service-day: `web-gateway` on October 19. Latency is null for `media-resize` on October 5 and `auth-api` on October 15. Neither is estimated or replaced with zero. Other metrics on those records are retained.

Error rate is `sum(errors) / sum(requests) × 100`, rather than an average of daily percentages. Requests and cost are observed totals; missing records may undercount actual activity. An entirely missing selection returns null totals and displays N/A. Zero request totals produce an unavailable error rate. Dates are calendar days processed in UTC to avoid timezone shifts.

Daily missing values create chart gaps. All-service daily totals use available records and disclose incomplete service coverage in tooltips and the daily-values table. Latest daily p95 is the most recent non-null daily reading within the selected range, with its actual date. Daily percentiles are never averaged into an overall p95.

### Warning rules

Compare the final seven selected calendar days against the preceding seven, using a weighted error rate for each service. Require at least 14 selected days, exactly one daily record per day in each window, and positive total requests in both windows.

Flag an increase of **at least 50% relative AND 0.2 percentage points absolute**. For a zero baseline, use only the absolute threshold. Sort warnings by absolute increase. These thresholds are documented heuristics, not established service-level targets. Missing comparison data is explicitly reported; no warning is not a claim of health.

## API and structure

`GET /api/usage` accepts optional `service`, `start`, and `end` query parameters. Dates use `YYYY-MM-DD` and must be inside October 1–30, 2026; unknown service names, invalid dates, out-of-bounds dates, and reversed ranges return HTTP 400 with `{ "error": "..." }`. Omitted dates default independently to the dataset bounds; omitted service means all services.

Example: [auth-api on October 1](http://127.0.0.1:3000/api/usage?service=auth-api&start=2026-10-01&end=2026-10-01).

The response contains `filters`, `options` (all services and dataset bounds), `summary`, `daily`, `services`, `trends` (windows, warnings, insufficient comparisons, and compared count), and `quality` (global cleanup/gaps and selected coverage). Percentages are numbers in percentage units; costs are USD; latency is milliseconds. Unavailable readings are null. Money is rounded only for display.

- `lib/usage.ts`: cleanup, date handling, metrics, coverage, comparisons, and filter validation. It runs on the server; the client imports only its TypeScript response type.
- `app/api/usage/route.ts`: HTTP validation and JSON response.
- `app/dashboard.tsx`: client filters, request cancellation, loading/retry states, chart, and tables. Calculation rules stay on the server.

## Checks

```sh
npm test
npm run typecheck
npx playwright install chromium
npm run test:e2e
npm run build
```

The browser suite starts a production build/server automatically when port 3000 is free. If an existing server is running, it reuses it locally; stop that server first to guarantee a production run. CI always starts a fresh server. Mobile tests use Chromium with iPhone-sized viewport and touch emulation, not a physical iPhone or Safari.

Unit/API tests cover deterministic exclusions, input preservation, null latency, weighted rates, inclusive filters, missing days, zero denominators, warning thresholds, insufficient history, and bad requests. Browser tests cover service/date filtering, table-only search, sorting, reset, warning drill-down, missing-day displays, delayed loading, retry, invalid ranges, keyboard focus, tooltips, and viewport overflow. Desktop/mobile screenshots are generated in the ignored `test-results` directory.

Verified on December 1, 2026: **28 unit/API tests passed, 10 desktop/mobile browser tests passed against a production server, TypeScript checks passed, and the production build passed**. The dependency audit reported zero vulnerabilities. The preserved input's SHA-256 matches the downloaded file: `b819e48538d09905f4a7a8b7c9cafab2da390ae0dc642480c698ec87220412c3`.

## Tradeoffs and next improvement

The original brief suggests about an hour. The requested scope here deliberately includes every stretch plus more visual polish and browser checks. Implementation and verification took approximately **13 minutes in one Codex-assisted session on December 1, 2026**, excluding the earlier conversational dataset analysis and planning. This is elapsed assisted work, not a claim of unaided engineering time.

This is a static assessment dataset, not a live monitoring system. The API computes in memory; it has no persistence or background ingestion. Search is intentionally limited to service names in the table. Filters reset on reload. No authentication is needed for the supplied non-secret data.

The first thing I would change is to obtain **authoritative service identifiers and data provenance**. The uppercase-record exclusion is a manual choice. A real pipeline should distinguish corrections, duplicate deliveries, and additional usage explicitly rather than infer their meaning from names and values.

The public repository includes this project's source, tests, README, original dataset, and dependency lockfile. Build output, test captures, dependencies, Vercel local settings, and environment files are ignored. No credentials or employer code are required.
