# Scheduled screening

[Research queue](https://co-dex.io/ai-casualty-index/review/) · [Report JSON](https://co-dex.io/ai-casualty-index/review.json) · [Inclusion criteria](../README.md#how-companies-qualify)

Cloudflare runs the [scheduled handler](../worker/index.ts) at minutes 17 and 47 of each hour, UTC. Only this handler contacts the market data providers and writes to KV. Opening a page reads saved data. A push to `main` still deploys the site through Workers Builds. No scheduled job needs a GitHub token, GitHub Actions runner or AI model.

## Finding companies

Each UTC day the Worker refreshes four feeds.

- The [Nasdaq screener](https://www.nasdaq.com/market-activity/stocks/screener) supplies US-listed companies in industries exposed to automation. [The industry list and search phrases](../worker/discovery.ts) are editable.
- [Stock Analysis industry lists](https://stockanalysis.com/stocks/industry/) provide a second source of new listings in 20 industries. Failed requests keep the last good list for each industry. The queue shows the last full refresh date for each feed. A recent delisting notice takes priority over an older listing record for research.
- [SEC full-text search](https://www.sec.gov/edgar/search/) looks for AI-related phrases in 8-K and 6-K filings and their exhibits. Each query uses the first page of results. A missed query is logged and does not invalidate other results.
- [Stock Analysis](https://stockanalysis.com/actions/delisted/) provides recent US delisting signals. The [earlier coverage review](price-screen-2026-12-29.csv) supplies additional symbols to revisit.

The Worker excludes tracked tickers and rotates through the rest, checking up to 1,728 histories a day. Each run takes the oldest checks first. New symbols with filing matches have priority over other new symbols. The pool changes with each refresh. An unavailable or stale history is counted separately. The report covers checks from the past seven days.

Each five-year series is checked for single-session drops after November 30, 2022 using the index’s [price rules](../src/market.ts). The report shows up to three qualifying moves per ticker, ranking an AI-related filing between the starting and ending closes first. This catches releases after market hours. A filing may discuss AI as a benefit or a general risk. Read the linked document, check the issuer and timing, and verify a company-specific connection before [adding a company](../CONTRIBUTING.md). Reported multi-day windows still need individual research. The search cannot cover every former listing or every news source.

The queue omits [reviewed events](../worker/reviewed.json) from pending research. Each record pairs a ticker and closing date with the SEC filing URL considered, or `null` for a price-only move. The Worker keeps screening those tickers. A different qualifying move or a new matching filing can bring a company back. [December 31 review](review-2026-12-31.md)

## Prices and former listings

The [price job](../worker/prices.ts) targets the latest completed US session after 5 p.m. Eastern. It reconciles Nasdaq’s market date and implied previous close with each stored price. If that fails, dated Stock Analysis closes must match the stored history and trading calendar. The Worker retries an incomplete refresh, including a check at 12:17 UTC before the next open. It holds the prior complete snapshot, defers new additions with older prices and reports delayed quotes. Investigate persistent errors in Workers Logs, especially a split or symbol change. Resolve a split by verifying the affected history and publishing a corrected baseline dated at least as recently as the live snapshot.

The [delisting checks](../worker/delist.ts) investigate matching removal notices, OTC successors and isolated missing series. Confirmation requires matching issuer identity, a final exchange history consistent with stored prices, an inactive listing or verified OTC transition, an SEC 8-K Item 3.01 and an exchange Form 25-NSE for the common shares. Pending deals, quote outages, ticker reuse and unsupported filing patterns stay out of automatic archival. Some foreign issuers and exchange transfers require review.

Confirmed exits leave the price refresh and CSV. The original exchange series stops at the last verified close. The same price and evidence tests determine whether it appears under former listings. A company that fails those tests stays outside the index. A new delisting cannot bring an unreviewed company into the index.

## Operating the Worker

The `INDEX_DATA` binding in [wrangler.jsonc](../wrangler.jsonc) holds three versioned values. `snapshot:v1` holds current prices and confirmed exits together, `scan:v1` holds private rotation state and source data, and `review:v1` holds the public report. KV propagation can take a short time. The site falls back to bundled prices on a KV outage. A deployment reuses saved histories for existing symbols. New tickers enter the next refresh from the checked-in baseline. The old [GitHub baseline refresh](../.github/workflows/prices.yml) can only be started manually.

To inspect the full live snapshot, request [prices.json](https://co-dex.io/ai-casualty-index/prices.json) with `Accept: application/vnd.ai-casualty-index+json`. Ordinary requests return only the live ticker map. When updating the local baseline, preserve the final series and filing for every retired ticker. Move any manually curated archive into the static data before removing it from the baseline.

For a local test with Node 24, run `npm ci`, `npm run build:portfolio` and `npx wrangler dev --local --test-scheduled`. In a second terminal, use the local handler below. It fetches public data and only writes to local KV.

```sh
curl 'http://127.0.0.1:8787/cdn-cgi/handler/scheduled?cron=17%2C47+*+*+*+*'
curl 'http://127.0.0.1:8787/ai-casualty-index/review.json'
```

For a separate deployment, create a dedicated KV namespace and replace the binding ID. Review Cloudflare’s Workers usage limits before enabling the schedule. The production Worker has no HTTP endpoint that starts a scan or changes the portfolio.
