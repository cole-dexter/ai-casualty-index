# AI Casualty Index

A responsive directory of US-listed shares, including depositary receipts, with daily USD closing prices, interactive charts and a linked article for each AI-related selloff. The website uses React, TypeScript and Vite. It uses the visual language of [co-dex.io](https://co-dex.io) and makes no changes to the portfolio.

## Run

Use Node 24 and npm. Run `npm ci` followed by `npm run dev`. The included snapshot works offline after installation. Use `npm run build` to produce the static site in `dist/`, served at the root of a web origin. Run `npm run preview` to check a build locally.

The Vite servers check for new closing prices at startup and hourly. The refresh script needs Python 3.10+ with the America/New_York time zone available and network access to Yahoo Finance. It attempts an update once per weekday after 5 pm Eastern, including catch-up after a server restart. It keeps the prior data for any ticker that fails validation. Reload the page to see new closes. Use `npm run refresh` for a manual refresh, or `npm run refresh -- ADBE HUBS` for specific symbols. A standalone static deployment needs a scheduled refresh and rebuild to receive new data. Check the data provider’s redistribution terms before publishing.

## Coverage

The index is curated. A qualifying stock has both a closing-price drawdown of at least 20% since November 30, 2022 and a decline of 5% or more during an AI-related selloff covered in published reporting. The reported selloff and the largest drawdown can cover different periods. Dates in the selloff field are the two comparison closes, including the preceding close for a one-day move. The displayed return includes every influence on the price. It does not estimate a causal effect of AI.

- `src/companies.json` contains the company order, sectors, selloff dates, reporting links, article dates and editorial notes.
- `public/prices.json` contains daily closes adjusted for splits. Charts omit weekends and market holidays. Percentage returns exclude dividends.
- To add coverage, refresh the symbol, verify its article and dates, add its entry and supply a monochrome SVG in `public/logos`. Document the mark in `LOGOS.md`. Run the data tests before release.
- Search with `/`. Select a company for a larger chart. Use the arrow keys, Home and End to inspect individual closes when the detail chart has focus. The selloff view highlights the reported period with up to 12 surrounding sessions on each side.

## Verification

Run `npm test` for the data, date calculations and drawdown checks. Run `npx playwright install chromium` if needed. With the server running, use `TEST_URL=http://localhost:5173 npm run test:ui`, adjusting the port as appropriate. The browser suite defaults to port 3000 and accepts `CHROMIUM_PATH` for an existing Chromium installation.

## Portfolio deployment

[Open the live tracker](https://co-dex.io/ai-casualty-index/)

Run `npm run build:portfolio` for the portfolio build. It sets the asset base to `/ai-casualty-index/` for JavaScript, CSS, fonts, icons, logos and prices. The hosting repository is [cole-dexter/co-dex.io](https://github.com/cole-dexter/co-dex.io). Its Cloudflare deployment serves the contents of this build’s `dist/` directory from `public/ai-casualty-index/`. The portfolio homepage and other projects use their own assets.

For a new release, test and build this repo, sync the resulting files into that directory, retain any newer daily closes from the live site and commit the portfolio update. Check the deployed URL with `TEST_URL=https://co-dex.io/ai-casualty-index/ npm run test:ui`. Changes to this source repository alone do not change the live portfolio.

The [portfolio refresh workflow](https://github.com/cole-dexter/co-dex.io/actions/workflows/ai-casualty-prices.yml) checks the Nasdaq market calendar and bulk quotes each weekday at 23:17 UTC. It uses a pinned copy of this repository’s `scripts/daily_close.py` and the live portfolio snapshot. It checks each new price against the prior close implied by Nasdaq’s net change. If Nasdaq is unavailable or sessions are missing, it checks dated Stock Analysis closes and verifies overlap with the snapshot. A split or unmatched history requires a full history refresh. If refresh or validation fails, the published snapshot stays unchanged. Update the workflow’s pinned commit when changing the scripts, company set or data validation.
