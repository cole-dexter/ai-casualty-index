# AI Casualty Index

[**Explore the live index ↗**](https://co-dex.io/ai-casualty-index/) · [How it works](#how-companies-qualify) · [Suggest a company](https://github.com/cole-dexter/ai-casualty-index/issues/new?template=company.yml)

[![Checks](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/checks.yml/badge.svg)](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/checks.yml)
[![Daily closes](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/prices.yml/badge.svg)](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/prices.yml)

How did investors react when students started using ChatGPT instead of paid homework help? What happened to design software stocks when generative tools arrived? This index pairs interactive share price charts with reporting on AI-related selloffs.

[![The index showing Adobe, HubSpot, Chegg, Upwork, Fiverr and Duolingo with one-year share price charts](docs/preview.png)](https://co-dex.io/ai-casualty-index/)

Try [Chegg](https://co-dex.io/ai-casualty-index/#CHGG) and select **Show on chart** to see the trading days around the selloff. Compare stocks across six time ranges, filter by sector, sort the list by return or export a filtered CSV. Search with `/` and use the arrow keys on a company’s chart to inspect each close.

## How companies qualify

The index covers US-listed shares and depositary receipts. Each company must meet both criteria.

- **At least a 20% drawdown** from a closing high to a later closing low since November 30, 2022, when ChatGPT launched.
- **At least a 5% drop during a documented selloff** that published reporting connects to AI competition, automation or changes in demand.

A company can recover and remain in the index. The highlighted selloff can be much shorter than the largest drawdown. For a one-day move, the starting price is the preceding session’s close. Longer windows follow the period discussed in the source.

**The numbers show the full price change.** They cannot isolate AI’s contribution from earnings, interest rates or other news. Coverage is curated and incomplete. This project is for research and general information.

## Data and updates

Prices are daily US dollar closes adjusted for splits, excluding dividends. Returns compare the latest close with the close on or before the selected start date, or the earliest available close for newer listings. YTD uses the prior year’s last close.

[Daily closes](.github/workflows/prices.yml) runs on weekdays at 23:17 UTC. It checks [Nasdaq](https://www.nasdaq.com/market-activity/stocks/screener) against the previous close, uses dated [Stock Analysis](https://stockanalysis.com/) quotes to fill gaps and falls back to full [Yahoo Finance](https://finance.yahoo.com/) histories when necessary. Only a validated, changed snapshot is committed. A failed update leaves the previous snapshot live.

- [Company records](src/companies.json) include the source URL, publication date and two comparison dates for each selloff.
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
| `npm test` | Check return calculations, selloff criteria and the snapshot |
| `npm run test:prices` | Test calendar handling, validation and backup feeds offline |
| `npm run test:ui` | Run Playwright against the dev server after `npx playwright install chromium` |
| `npm run build` | Type-check and build a standalone site at the web root |
| `npm run build:portfolio` | Build the production tree under `dist/ai-casualty-index/` |

## Deployment

Cloudflare Workers Builds watches `main` in this repository. It runs `npm test && npm run build:portfolio` before publishing the static files in `dist/` with `npx wrangler deploy`. The tracker serves [co-dex.io/ai-casualty-index/](https://co-dex.io/ai-casualty-index/) independently of the [portfolio](https://github.com/cole-dexter/co-dex.io). The [deployed revision](https://co-dex.io/ai-casualty-index/version.json) identifies the source commit.

Cloudflare routes `co-dex.io/ai-casualty-index` and `co-dex.io/ai-casualty-index/*` to the `ai-casualty-index` Worker. Route assignments are managed in the Cloudflare zone. The domain’s other paths stay with the portfolio Worker.

Pull requests run [GitHub checks](.github/workflows/checks.yml) without deploying. See [Contributing](CONTRIBUTING.md) to propose a correction, add coverage or test the production path locally.
