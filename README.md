This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Optimizer evaluation contract (source-only hardening)

The existing Rust algorithms remain the only optimization backend; no TypeScript HRP fallback is used when a requested method fails. The web benchmark requires one valid result per canonical method, with complete finite long-only weights summing to one. Invalid or unavailable results return an error instead of substituted allocations.

The web UI aligns all selected assets on a common consecutive UTC-day axis, rejects missing assets, invalid closes, duplicate dates and gaps, excludes today's UTC day, and submits both aligned prices and dates. Legacy numeric arrays are accepted only as caller-asserted aligned daily crypto data (not verified dates). The returned evaluation metadata states the interval, observation count, annualization, risk-free assumption and alignment kind. The upstream warehouse daily-close completeness/provenance still needs independent validation.

Metrics use simple price returns, a constant-weight portfolio rebalanced every observation, 365 daily crypto periods per year, arithmetic annualized mean, sample standard deviation, 5% effective annual risk-free rate converted to daily, downside deviations relative to that daily target, and compounded drawdown. Undefined Sharpe or Sortino is null (N/A). The metrics use the same sample on which weights were fitted, gross of fees/slippage; this is not a backtest or forecast. The UI shows the actual sample range and points for the tested methods instead of a simulated efficient frontier. A real constrained covariance-aware frontier and walk-forward evaluation remain future work. The pipeline method here is its fully invested long-only projection, not cash-preserving CVaR control.

Verification: Node 22, npm ci --ignore-scripts, node --experimental-strip-types --test test/optimization-data.test.mjs, ./node_modules/.bin/tsc --noEmit. No server or production deployment in this change.

## Strict warehouse daily source (source-only)

GET /api/klines requires distinct symbols (2–12 uppercase warehouse identifiers),
start and end inclusive YYYY-MM-DD UTC dates, at most 366 days, end before
today UTC. Source timeframe is always 1m. WAREHOUSE_EXCHANGE selects one venue
(default binance, matching warehouse naming), not user-controlled; optional
exchange parameter must match. No aggregated or merged-venue request.
WAREHOUSE_URL defaults to the existing local /api/v1 base. HTTP month chunks
use explicit exchange, UTC start 00:00 and end 23:59 minute-open instants.
The inspected warehouse-go 1177d16 source returns Unix-second numeric timestamp,
OHLCV fields; omitted exchange merges all venues. This source adapter has not
been exercised against the running warehouse. Older/incompatible response
formats fail closed rather than guessed. No claim about spot vs futures.

Local WAREHOUSE_DATA_DIR supports SYMBOL/klines_1m/EXCHANGE/YYYY-MM.parquet;
for binance only, also the flat legacy monthly file (warehouse's convention).
Require exactly one file per month; reject overlapping sources, corruption,
missing file, path traversal and symlink aliases. Read a bounded byte snapshot,
validate Parquet metadata row count and OHLCV. Trusted filesystem root is
assumed (not defense against concurrent malicious filesystem mutation).

Both paths require exactly one valid minute-open row per UTC minute of
each requested day: 1440 unique minutes, no imputation, no duplicate
deduplication. Unsorted input is accepted, actual 23:59 close selected.
HTTP rejects out-of-range rows; local monthly files may contain other dates
and are filtered to the requested range. No partial basket, silent
intersection trimming or source fallback. Sequential symbols/months,
16MiB raw chunk limit, 15s HTTP chunk timeout, 90s request abort budget,
single in-flight reader per Next process (not global concurrency or hard
CPU deadline); large ranges can fail within the budget.

Response changes from a bare map to portfolio.warehouse_daily.v1 envelope:
series (symbol -> {timestamp,close}[]), provenance (source, exchange,
market_type unverified, interval, timestamp_convention, start/end,
daily_coverage, digest_scope, point_in_time_verified=false, retrieval time,
per-symbol monthly chunk SHA256/byte size/minute row count).
Hashes attest bytes consumed, not source accuracy, authenticity, upstream
completeness beyond returned rows, or historical point-in-time availability.
HTTP hashes decoded response body bytes; local hashes full Parquet file bytes.
Not a durable raw archive; output metadata is not a signed attestation.
UI updated to require the envelope and the exact requested date range and
label venue/market type. Legacy optimizer benchmark still accepts caller
prices and dates, so provenance is not an authorization guarantee or bound
to backend calculations yet. No production deployment or authentication change.

Checks: Node 22, tsc --noEmit, 13 node tests including generated zstd
Parquet, six disposable Next dev route HTTP cases. For fixture tests, install
pyarrow in a research Python environment and set PARQUET_FIXTURE_PYTHON to
that interpreter; run node --experimental-strip-types --test test/*.test.mjs.
Run NODE=/path/to/node /path/to/python test/warehouse-route-smoke.py
from repo root. No production build or browser UI test in this milestone.

### Private optimizer-reader integration (disabled by default)

GET /api/internal/warehouse-daily accepts only exact exchange, comma-separated
distinct symbols, start and end (inclusive 101–366 completed UTC days), no
caller-provided destination. Enable with explicit WAREHOUSE_INTERNAL_MODE
(http or parquet), WAREHOUSE_EXCHANGE, WAREHOUSE_INTERNAL_TOKEN (dedicated
43-character random base64url, separate from optimizer-service/OAuth keys),
and WAREHOUSE_URL (fixed http://127.0.0.1:port/api/v1) or WAREHOUSE_DATA_DIR.
The internal reader never falls back to another source or venue.
The authorized gateway sends Authorization: Bearer and X-Warehouse-Nonce
(fresh 43-character base64url). A successful response is bounded to 512 KiB
and X-Warehouse-MAC is lowercase hex HMAC-SHA256 over
"portfolio.warehouse_daily.v1\n" + nonce + "\n" + exact UTF-8 body.
Errors are generic, unsigned and no-store; no redirects or browser Origin.
This is a shared-secret reader attestation, not a signature from the exchange.
Market type and historical point-in-time remain unverified. The existing
public klines route is unchanged in contract; basket loading has a best-effort
single in-process slot (not a distributed quota). No live configuration or
deployment applied. For network separation a reviewed private authenticated
transport is still required.

Tests: node --experimental-strip-types --test test/warehouse-internal.test.mjs.
The cross-repository pipe fixture test/warehouse-reader-pipe.mjs uses generated
minute rows only; no actual warehouse traffic, sockets or production keys.

The explicit test-only reader pipe also supports a captured read-only
Parquet snapshot via AGENT_TEST_WAREHOUSE_SNAPSHOT (fixture only). It checks
the fixed eight-file manifest before serving the actual strict reader and
never falls back to live HTTP. Workspace acceptance on 2026-11-29: actual
server1 legacy flat BTCUSDT/ETHUSDT Jan–Apr 2025 files, 3,809,322 bytes,
101 complete days each, 290,880 unique minutes, 220ms local reader; seven
public BTC daily closes matched exactly. Public month transfer failed at the
15s budget; actual deployment/TLS performance not established. Captured
files and reports are outside this repo in workspace console, not committed.
