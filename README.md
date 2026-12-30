# AI Casualty Index

[**Explore the live index ↗**](https://co-dex.io/ai-casualty-index/) · [How it works](#how-companies-qualify) · [Suggest a company](https://github.com/cole-dexter/ai-casualty-index/issues/new?template=company.yml)

[![Checks](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/checks.yml/badge.svg)](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/checks.yml)
[![Daily closes](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/prices.yml/badge.svg)](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/prices.yml)

Which stocks stayed down after an AI-related selloff? The index pairs three-year share price charts with reports about how AI could change demand for a company’s products or services.

[![Three-year share price charts for Adobe, HubSpot, Chegg, Upwork, Fiverr and Wix](docs/preview.png)](https://co-dex.io/ai-casualty-index/)

Open [Chegg](https://co-dex.io/ai-casualty-index/#CHGG) and select **Show on chart** to follow the stock from the start of its selloff through the latest close. Use [Reported impact](https://co-dex.io/ai-casualty-index/?evidence=demand) to see companies that linked weaker demand or delayed purchases to AI. [Investor concern](https://co-dex.io/ai-casualty-index/?evidence=specific) covers specific risks identified by investors or analysts.

Search with `/`, filter by sector, sort the list by return or export the filtered CSV. Search for an excluded company by its exact name or ticker to see why it missed the cutoff. Use the arrow keys on a company’s chart to inspect each close.

## How companies qualify

We review US-listed shares and depositary receipts. The [screening rules](src/market.ts) run on every price update. Changing the chart range leaves membership unchanged.

1. **Company-specific evidence.** A company disclosure or published report must link a selloff of at least 5% to an AI risk affecting a specific product, service or revenue stream. Broad sector reactions alone are insufficient.
2. **Persistent three-year loss.** The latest close must be at least 20% below its level three years earlier. The stock must also meet this test on at least 63 of the latest 126 trading days. For each day, we use the close on or before its own three-year anniversary. Days without three full years of history don’t count toward 63.
3. **Lasting loss after the selloff.** At least 126 trading days (roughly six months) must have passed since the reported selloff ended. The latest close must still be at least 20% below the starting close.
4. **No sustained recovery.** If the stock closed at or above the starting price for 20 consecutive trading days after the selloff, that event is retired. A subsequent decline needs a separately documented event.

For a one-day move, the starting price is the preceding session’s close. Longer windows follow the period discussed in the source. The thresholds are editorial choices. A company leaves as soon as it fails a test. The price history stays available for future reviews.

**The numbers show the full price change.** They cannot isolate AI’s contribution from earnings, interest rates or other news. Coverage is curated and incomplete. This project is for research and general information.

## Data and updates

Prices are daily US dollar closes adjusted for splits, excluding dividends. Returns compare the latest close with the close on or before the selected start date, or the earliest available close for newer listings. YTD uses the prior year’s last close.

[Daily closes](.github/workflows/prices.yml) runs on weekdays at 23:17 UTC. It checks [Nasdaq](https://www.nasdaq.com/market-activity/stocks/screener) against the previous close, uses dated [Stock Analysis](https://stockanalysis.com/) quotes to fill gaps and falls back to full [Yahoo Finance](https://finance.yahoo.com/) histories when necessary. Only a validated, changed snapshot is committed. A failed update leaves the previous snapshot live.

- [Company records](src/companies.json) include every candidate reviewed, its evidence category, source URL, publication date and two comparison dates for the selloff.
- [Price history](public/prices.json) maps each ticker to a series of `[YYYY-MM-DD, close]` pairs.
- [Company marks](LOGOS.md) and [third-party notices](public/NOTICE.txt) identify the sources of logos, fonts and libraries. Market data, articles and trademarks remain subject to their respective owners’ terms.

## Run locally

Use Node.js 24 and npm. The included snapshot works without API keys. Python 3.10 or newer with US Eastern time zone data is needed for price updates and their tests.

```sh
git clone https://github.com/cole-dexter/ai-casualty-index.git
cd ai-casualty-index
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173/). Vite checks for stale prices while running. For a manual history refresh, use `npm run refresh` or specify symbols with `npm run refresh -- ADBE HUBS`.

| Command | Purpose |
| --- | --- |
| `npm test` | Check returns, persistence, recoveries, evidence and the snapshot |
| `npm run test:prices` | Test calendar handling, validation and backup feeds offline |
| `npm run test:ui` | Run Playwright against the dev server after `npx playwright install chromium` |
| `npm run build` | Type-check and build a standalone site at the web root |
| `npm run build:portfolio` | Build the production tree under `dist/ai-casualty-index/` |

## Deployment

Cloudflare Workers Builds watches `main` in this repository. It runs `npm test && npm run build:portfolio` before publishing the static files in `dist/` with `npx wrangler deploy`. The tracker serves [co-dex.io/ai-casualty-index/](https://co-dex.io/ai-casualty-index/) independently of the [portfolio](https://github.com/cole-dexter/co-dex.io). The [deployed revision](https://co-dex.io/ai-casualty-index/version.json) identifies the source commit.

Cloudflare routes `co-dex.io/ai-casualty-index` and `co-dex.io/ai-casualty-index/*` to the `ai-casualty-index` Worker. Route assignments are managed in the Cloudflare zone. The domain’s other paths stay with the portfolio Worker.

Pull requests run [GitHub checks](.github/workflows/checks.yml) without deploying. See [Contributing](CONTRIBUTING.md) to propose a correction, add coverage or test the production path locally.
