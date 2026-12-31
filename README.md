# AI Casualty Index

[**Explore the live index ↗**](https://co-dex.io/ai-casualty-index/) · [How it works](#how-companies-qualify) · [Coverage review](docs/coverage-review.md) · [Suggest a company](https://github.com/cole-dexter/ai-casualty-index/issues/new?template=company.yml)

[![Checks](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/checks.yml/badge.svg)](https://github.com/cole-dexter/ai-casualty-index/actions/workflows/checks.yml)

Which stocks stayed down after an AI-related selloff? The index pairs three-year share price charts with reports about how AI could change demand for a company’s products or services.

[![Three-year share price charts for Adobe, HubSpot, Chegg and Upwork](docs/preview.png)](https://co-dex.io/ai-casualty-index/)

Open [Chegg](https://co-dex.io/ai-casualty-index/#CHGG) and select **Show on chart** to follow the stock from the start of its selloff through the latest close. Use [Reported impact](https://co-dex.io/ai-casualty-index/?evidence=demand) to see companies that linked AI to weaker demand, fewer visits, lost billable work or delayed purchases. [Investor concern](https://co-dex.io/ai-casualty-index/?evidence=specific) covers risks to specific products, sales or margins.

Search with `/`, filter by sector or sort the list by return. Search for a tracked company by its exact name or ticker to see why it missed the cutoff. Use the arrow keys on a company’s chart to inspect each close. The book icon opens [Methodology](https://co-dex.io/ai-casualty-index/#methodology), where **Export CSV** downloads the current listings in your filtered view for the selected range.

[**Former listings**](https://co-dex.io/ai-casualty-index/#former) appear below current companies. [Getty Images (GETY)](https://co-dex.io/ai-casualty-index/#GETY) fell 9.18% on the day of a [UK court ruling involving Stability AI](https://www.rappler.com/technology/getty-images-largely-loses-landmark-uk-lawsuit-stability-ai-image-generator/). [Getty later described pressure on iStock](https://www.fool.com/earnings/call-transcripts/2026/05/11/getty-images-gety-q1-2026-earnings-transcript/) from AI search and image generation. Its [SEC filing](https://www.sec.gov/Archives/edgar/data/1898496/000162828026074191/gety-20260930.htm) also documents debt, the NYSE suspension and Chapter 11.

[LivePerson (LPSN)](https://co-dex.io/ai-casualty-index/#LPSN) described [AI chatbot competition](https://stockanalysis.com/stocks/lpsn/transcripts/343721-q2-2025/) alongside slower bookings and concerns about its finances. Its chart ends on September 3, 2026, before [SoundHound acquired it](https://www.sec.gov/Archives/edgar/data/1102993/000119312526383671/d112155d8k.htm). The [coverage review](docs/coverage-review.md) explains how we assessed former listings and why some large declines failed to qualify.

## How companies qualify

We review US-listed shares and depositary receipts. The [screening rules](src/market.ts) run on every price update. Changing the chart range leaves membership unchanged.

1. **Company-specific evidence.** A company disclosure or published report must link a selloff of at least 5% to an AI risk affecting a specific product, service, revenue stream or margin. Broad sector reactions alone are insufficient.
2. **Persistent three-year loss.** The latest close must be at least 20% below its level three years earlier. The stock must also meet this test on at least 63 of the latest 126 trading days. For each day, we use the close on or before its own three-year anniversary. Days without three full years of history don’t count toward 63.
3. **Lasting loss after the selloff.** At least 126 trading days (roughly six months) must have passed since the reported selloff ended. The latest close must still be at least 20% below the starting close.
4. **No sustained recovery.** If the stock closed at or above the starting price for 20 consecutive trading days after the selloff, that event is retired. A subsequent decline needs a separately documented event.

For a one-day move, the starting price is the preceding session’s close. Longer windows follow the period discussed in the source. The thresholds are editorial choices. A company leaves as soon as it fails a test. The price history stays available for future reviews.

For a former listing, we run the same tests at the final exchange close and preserve qualifying charts through that date. Getty’s [price history](https://stockanalysis.com/quote/otc/GETYQ/history/) runs from July 25, 2022 through September 28, 2026. The chart excludes the earlier acquisition vehicle and later over-the-counter trades. Search for either GETY or GETYQ. The live count, update date and CSV only cover current listings.

**The numbers show the full price change.** They cannot isolate AI’s contribution from earnings, interest rates or other news. Coverage is curated and incomplete. This project is for research and general information.

## Data and updates

Prices are daily US dollar closes adjusted for splits, excluding dividends. Returns compare the latest close with the close on or before the selected start date, or the earliest available close for newer listings. YTD uses the prior year’s last close.

The [Cloudflare Worker](worker/index.ts) scans 36 tickers every half hour and refreshes the list of companies, AI-related SEC filings and delisting notices daily. It checks closing prices after 5 p.m. New York time. Workers KV keeps the latest complete snapshot and screening results between deployments. GitHub runs checks on code changes.

The [live research queue](https://co-dex.io/ai-casualty-index/review/) separates price patterns from those with a nearby SEC filing. A match still needs a reviewer to verify the AI connection. The [first 15 decisions](docs/review-2026-12-31.md) explain why Clarivate and Amdocs qualified. [How the automation works](docs/automation.md) covers the schedule, confirmation rules, data sources and failure handling.

- [Company records](src/companies.json) include each tracked candidate, its evidence category, sources, publication date and two comparison dates for the selloff. The [broader price screen](docs/price-screen-2026-12-29.csv) is a dated research snapshot.
- [Live prices](https://co-dex.io/ai-casualty-index/prices.json) map each current ticker to `[YYYY-MM-DD, close]` pairs. [Local prices](public/prices.json) bootstrap the Worker and serve as the static fallback.
- [Historical archives](src/archived-prices.json) and newly confirmed former listings in KV are separate from the daily refresh.
- [Company marks](LOGOS.md) and [third-party notices](public/NOTICE.txt) identify the sources of logos, fonts and libraries. Market data, articles and trademarks remain subject to their respective owners’ terms.
