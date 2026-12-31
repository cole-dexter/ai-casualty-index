import { minimumDownDays, observationDays, screen, type Quote } from '../src/market.ts'
import type { Lead, Company, IndustryFeeds } from './discovery.ts'
import type { DelistingSignal } from './delist.ts'
import reviewed from './reviewed.json' with { type: 'json' }

export type Catalog = {
  sources: { nasdaq: string; sec: string; delistings: string; industries?: string }
  industries?: IndustryFeeds
  listings: Company[]
  leads: Lead[]
  removals: DelistingSignal[]
}

export const emptyCatalog = (): Catalog => ({
  sources: { nasdaq: '', sec: '', delistings: '' }, listings: [], leads: [], removals: [],
})

export type Prospect = {
  ticker: string
  name: string
  leads: Lead[]
  removal?: string
}

export function prospects(catalog: Catalog, seeds: string[], tracked: Set<string>) {
  const pool = new Map<string, Prospect>()
  function include(ticker: string, name: string) {
    if (tracked.has(ticker) || !/^[A-Z]{1,5}$/.test(ticker)) return
    if (!pool.has(ticker)) pool.set(ticker, { ticker, name, leads: [] })
    return pool.get(ticker)!
  }
  const listed = new Map<string, string>()
  function addListings(companies: Company[], date: string) {
    for (const { symbol, name } of companies) {
      include(symbol, name)
      if (date > (listed.get(symbol) ?? '')) listed.set(symbol, date)
    }
  }
  addListings(catalog.listings, catalog.sources.nasdaq)
  for (const feed of Object.values(catalog.industries ?? {})) addListings(feed.companies, feed.date)
  for (const { ticker, name, date, laterTicker } of catalog.removals) {
    // The removal list sometimes contains only the successor OTC symbol.
    // Never treat its trading history as the original exchange series.
    if (laterTicker || (listed.get(ticker) ?? '') >= date) continue
    const entry = include(ticker, name)
    if (entry && (!entry.removal || entry.removal < date)) entry.removal = date
  }
  for (const lead of catalog.leads) include(lead.symbol, lead.name)?.leads.push(lead)
  for (const ticker of seeds) include(ticker, ticker)
  return [...pool.values()]
}

const round = (n: number) => Number(n.toFixed(2))
type Event = { from: string; to: string; move: number; since: number; filing?: Lead }

// This is a numerical pre-screen. A filing match is a research lead only.
// No discovery result can change the curated evidence field or membership.
export function findEvents(quotes: Quote[], prospect: Prospect, checked: string) {
  const lastClose = quotes.at(-1)?.[0]
  if (!lastClose || quotes.length < observationDays + 2) return
  const trend = screen(quotes, { selloff: [quotes[0][0], quotes[1][0]], evidence: 'indirect' })
  if (!trend || trend.threeYear === null || trend.downDays < minimumDownDays || trend.reason === 'trend') return
  const events: Event[] = []
  for (let i = 1; i < quotes.length - observationDays; i++) {
    const [from, before] = quotes[i - 1]
    const [to, after] = quotes[i]
    if (to <= '2022-11-30' || after > before * 0.95 + 1e-8) continue
    // Evaluate the exact production price, persistence, and recovery tests
    // under the hypothesis that a reviewer can establish a specific risk.
    const check = screen(quotes, { selloff: [from, to], evidence: 'specific' })
    if (!check || check.reason) continue
    const filing = prospect.leads.find(l => l.date >= from && l.date <= to)
    events.push({ from, to, move: round(100 * (after / before - 1)), since: round(check.sinceStart), filing })
  }
  if (!events.length) return
  events.sort((a, b) => Number(!!b.filing) - Number(!!a.filing) || a.move - b.move)
  return {
    ticker: prospect.ticker, name: prospect.name, checked, lastClose,
    threeYear: round(trend.threeYear), downDays: trend.downDays,
    events: events.slice(0, 3), former: !!prospect.removal,
  }
}

export type RecordOfChecks = Record<string, {
  at: string
  candidate?: ReturnType<typeof findEvents>
  error?: boolean
}>

// A decision covers only the move and evidence a reviewer actually saw.
// Keep scanning the ticker. A new event or source reopens the question.
const decisions: Record<string, Record<string, string | null>> = reviewed

export function pendingResearch(candidate: ReturnType<typeof findEvents>) {
  if (!candidate) return []
  const previous = decisions[candidate.ticker]
  if (!previous) return [candidate]
  const events = candidate.events.filter(e =>
    !Object.hasOwn(previous, e.to) || (e.filing && previous[e.to] !== e.filing.url),
  )
  return events.length ? [{ ...candidate, events }] : []
}

// Oldest first. Prioritize filing matches within each pass without starving
// symbols when the list changes, or retrying a bad feed forever.
export function nextBatch(pool: Prospect[], checks: RecordOfChecks, limit: number) {
  return pool.slice().sort((a, b) =>
    (checks[a.ticker]?.at ?? '').localeCompare(checks[b.ticker]?.at ?? '') ||
    Number(!!b.leads.length) - Number(!!a.leads.length) || a.ticker.localeCompare(b.ticker),
  ).slice(0, limit)
}
