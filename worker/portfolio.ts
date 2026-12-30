import type { History, Quote } from '../src/market.ts'
import { checkDelisting, type DelistingArchive, type DelistingSignal } from './delist.ts'
import { previousSession, refreshBatch, refreshChunk, targetSession } from './prices.ts'

export type Snapshot = {
  prices: History
  retired: Record<string, { archive: DelistingArchive; quotes: Quote[] }>
}
export type Listing = { ticker: string; name: string }

export function mergeSnapshot(base: History, saved: Snapshot | null): Snapshot {
  const prices: History = {}
  const retired: Snapshot['retired'] = {}
  for (const [ticker, quotes] of Object.entries(base)) {
    const prior = saved?.prices[ticker]
    if (saved?.retired[ticker]) retired[ticker] = saved.retired[ticker]
    // A verified correction (for example a split) can replace the same day.
    else prices[ticker] = prior && prior.at(-1)![0] > quotes.at(-1)![0] ? prior : quotes
  }
  return { prices, retired }
}

export async function updatePortfolio(
  snapshot: Snapshot, listings: Listing[], removals: DelistingSignal[], now: Date,
  services = { refreshBatch, refreshChunk, checkDelisting },
) {
  const target = targetSession(now)
  const prices = { ...snapshot.prices }
  const retired = { ...snapshot.retired }
  const signals = new Set(removals.flatMap(row => [
    row.ticker, ...(row.laterTicker?.endsWith('Q') ? [row.ticker.slice(0, -1)] : []),
  ]))
  const pending: string[] = []
  const checked = new Set<string>()
  async function inspect(company: Listing) {
    const { ticker } = company
    if (!prices[ticker] || checked.has(ticker)) return
    checked.add(ticker)
    const result = await services.checkDelisting(company, prices[ticker], now.toISOString().slice(0, 10))
    if (result.status === 'none') return
    if (result.status === 'confirmed') {
      const { quotes, archive } = result
      const stored = prices[ticker].length
      if (archive.lastClose <= target && quotes.length >= stored &&
          quotes.at(-1)?.[0] === archive.lastClose &&
          quotes.slice(stored).every(([day], i) => previousSession(day) === quotes[stored + i - 1][0])) {
        retired[ticker] = { quotes, archive }
        delete prices[ticker]
        return
      }
    }
    console.warn('Delisting needs review', ticker, result.status === 'review' ? result.reason : 'Check exchange sessions')
    pending.push(ticker)
  }
  for (const company of listings) if (signals.has(company.ticker)) await inspect(company)

  const due = Object.keys(prices).filter(t => prices[t].at(-1)![0] < target)
  if (!due.length) return { snapshot: { prices, retired }, pending, missing: [] }
  try {
    const current = await services.refreshBatch(prices, now)
    return { snapshot: { prices: current, retired }, pending, missing: [] }
  } catch (error) {
    console.warn('Using dated prices', String(error))
  }

  let staged = prices
  const failed = new Set<string>()
  for (let i = 0; i < due.length; i += 24) {
    const chunk = await services.refreshChunk(staged, due.slice(i, i + 24), now)
    staged = chunk.prices
    for (const ticker of Object.keys(chunk.errors)) failed.add(ticker)
  }
  // A few stale histories can signal a suspension missed by the feed. A
  // widespread quote outage should not launch dozens of delisting lookups.
  if (failed.size <= 8) {
    for (const company of listings) if (failed.has(company.ticker)) await inspect(company)
  }
  for (const ticker of failed) if (retired[ticker]) delete staged[ticker]
  const missing = Object.keys(staged).filter(t => staged[t].at(-1)![0] !== target)
  // A new ticker can come from an older baseline than the live snapshot.
  // If catch-up fails, hold that addition until all prices share a date.
  // Verified exits still take effect, including during a quote outage.
  if (missing.length) {
    const latest = Object.values(prices).map(q => q.at(-1)![0]).sort().at(-1)
    for (const [symbol, quotes] of Object.entries(prices)) {
      if (quotes.at(-1)![0] === latest) continue
      delete prices[symbol]
      if (!missing.includes(symbol)) missing.push(symbol)
    }
  }
  return { snapshot: { prices: missing.length ? prices : staged, retired }, pending, missing }
}
