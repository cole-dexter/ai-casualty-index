# Contributing

## Suggest a company or report a correction

[Open a coverage issue](https://github.com/cole-dexter/ai-casualty-index/issues/new?template=company.yml) with the ticker, trading dates and a link to a credible report. Explain what connects the company’s price move to AI. Please distinguish a reported business impact from investor speculation and mention other factors where known.

For a site bug, [open an issue](https://github.com/cole-dexter/ai-casualty-index/issues/new) with the URL, browser, steps to reproduce and the expected result. Leave out personal information and credentials.

## Add a company

1. Review the [inclusion criteria](README.md#how-companies-qualify). Check that the ticker refers to the same security throughout the window. Use the dates established by the source. If the stock recovered, a new decline needs fresh evidence.
2. Use `npm run refresh -- TICKER` to fetch the daily closing history. Align the new series with the final date in the checked-in snapshot. The Worker will catch up to the live trading date after deployment. If the baseline is over three months old, update it from the [live data](docs/automation.md) and reconcile confirmed exits first.
3. Add an entry to `src/companies.json`. Use an existing sector when possible. For `selloff`, give the ISO dates of the two closing prices used in the calculation. Use `date` for the publication date. Write the note in your own words. Set `evidence` to `demand` when management links weaker demand, lost traffic, fewer billable hours or buying delays to AI, `specific` for a documented risk to a particular product, revenue stream or margin, or `indirect` for weaker links. Indirect cases stay outside the published index. Use `related` for supporting reports, particularly when a window spans multiple events.
4. Supply a monochrome, transparent SVG at `public/logos/TICKER.svg`. Use only static shapes and paths, without scripts or remote resources. Add attribution to [LOGOS.md](LOGOS.md).
5. Verify the chart, source and light and dark themes. Include the supporting report in your pull request.

For a delisted stock, check the same criteria at its last exchange close. If it qualifies, follow the GETY or LPSN record in `src/companies.json`. Provide the final trading date and exchange, a subsequent ticker if applicable, and sources for the business impact and delisting. Store only the listed sessions in `src/archived-prices.json` under the original ticker and keep it out of the daily snapshot.

## Check a change

Follow the [local setup](README.md#run-locally). Run `npm test`, `npm run test:prices` and `npm run build:portfolio`. To exercise the same paths as production, serve the finished build.

```sh
python3 -m http.server 4399 --bind 127.0.0.1 --directory dist
```

In another terminal, run the browser tests.

```sh
npx playwright install chromium
TEST_URL=http://127.0.0.1:4399/ai-casualty-index/ npm run test:ui
```

If you already have Chromium, set `CHROMIUM_PATH` to its executable instead of downloading it. Keep generated builds, local credentials and unrelated quote changes out of the pull request.
