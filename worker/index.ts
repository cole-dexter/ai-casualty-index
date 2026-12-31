import companies from '../src/companies.json' with { type: 'json' }
import { screen, type History } from '../src/market.ts'
import { fetchLeads, fetchUniverse, refreshIndustries } from './discovery.ts'
import { discoverDelistings } from './delist.ts'
import { mergeSnapshot, updatePortfolio, type Snapshot } from './portfolio.ts'
import { fetchHistory, targetSession } from './prices.ts'
import { emptyCatalog, findEvents, nextBatch, pendingResearch, prospects, type Catalog, type RecordOfChecks } from './screening.ts'

const root = '/ai-casualty-index/'
const base = 'https://co-dex.io' + root
const snapshotKey = 'snapshot:v1'
const reviewKey = 'review:v1'
const batchSize = 36
const active = companies.filter(c => !c.archive)
const tracked = new Set(companies.flatMap(c => [c.ticker, c.archive?.laterTicker || '']))

type State = {
  catalog: Catalog
  checks: RecordOfChecks
  feedsAt?: string
  pricesAt?: string
  missing: string[]
  pending: string[]
  attempts: number
}

async function syncSources(catalog: Catalog, day: string) {
  // Retain the last usable feed independently when a provider is down.
  const [listings, leads, removals, industries] = await Promise.allSettled([
    fetchUniverse(), fetchLeads(day), discoverDelistings(day),
    refreshIndustries(catalog.industries ??= {}, day),
  ])
  if (industries.status === 'fulfilled' && industries.value) catalog.sources.industries = day
  else catalog.sources.industries ??= ''
  if (listings.status === 'fulfilled') {
    catalog.listings = listings.value
    catalog.sources.nasdaq = day
  } else console.warn('Nasdaq screener unavailable', String(listings.reason))
  if (leads.status === 'fulfilled') {
    catalog.leads = leads.value
    catalog.sources.sec = day
  } else console.warn('SEC discovery unavailable', leads.reason)
  if (removals.status === 'fulfilled') {
    catalog.removals = removals.value
    catalog.sources.delistings = day
  } else console.warn('Delistings unavailable', removals.reason)
}

async function scan(state: State, now: Date, seeds: string[]) {
  const pool = prospects(state.catalog, seeds, tracked)
  const batch = nextBatch(pool, state.checks, batchSize)
  const at = now.toISOString()
  const target = targetSession(now)
  for (let i = 0; i < batch.length; i += 3) {
    await Promise.all(batch.slice(i, i + 3).map(async prospect => {
      const { ticker, removal } = prospect
      try {
        const history = await fetchHistory(ticker, now)
        const close = history.at(-1)![0]
        if (removal ? Math.abs(Date.parse(removal) - Date.parse(close)) > 7 * 86400000 : close !== target)
          throw new Error('Stale quote or unverified exchange cutoff')
        state.checks[ticker] = { at, candidate: findEvents(history, prospect, at.slice(0, 10)) }
      } catch (error) {
        state.checks[ticker] = { at, error: true }
        console.warn('Skipped price history', ticker, String(error))
      }
    }))
  }
  // Drop expired symbols and avoid showing old results as current after outages.
  const keep = new Set(pool.map(p => p.ticker))
  for (const t of Object.keys(state.checks)) if (!keep.has(t)) delete state.checks[t]
  const recent = Object.values(state.checks).filter(c => now.getTime() - Date.parse(c.at) < 7 * 86400000)
  const candidates = recent.flatMap(r => pendingResearch(r.candidate))
    .sort((a,b) => Number(!!b.events[0].filing) - Number(!!a.events[0].filing) || a.threeYear - b.threeYear)
  const errors = recent.filter(c => c.error).length
  const succeeded = batch.some(p => !state.checks[p.ticker].error)
  return { succeeded, size: pool.length, checked: recent.length - errors, errors, candidates }
}

export async function run(env: Env, now: Date) {
  const kv = env.INDEX_DATA
  const day = now.toISOString().slice(0, 10)
  const target = targetSession(now)
  const state = await kv.get<State>('scan:v1', 'json') ?? {
    catalog: emptyCatalog(), checks: {}, missing: [], pending: [], attempts: 0,
  }
  const first = state.feedsAt !== day
  if (first || (now.getUTCMinutes() < 30 && now.getUTCHours() % 6 === 0 &&
      Object.values(state.catalog.sources).some(s => s !== day))) {
    await syncSources(state.catalog, day)
    state.feedsAt = day
  }
  const saved = await kv.get<Snapshot>(snapshotKey, 'json')
  let snapshot = saved
  if (state.pricesAt !== target) state.attempts = 0
  // One close per trading session, plus bounded retries for late data. Also
  // inspect removals on non-trading days and reconcile new code deployments.
  const morning = now.getUTCHours() === 12 && now.getUTCMinutes() < 30
  const refresh = !saved || first || !state.attempts || (state.missing.length && (state.attempts < 5 || morning)) ||
    active.some(c => !saved.prices[c.ticker] && !saved.retired[c.ticker] && !state.missing.includes(c.ticker))
  if (refresh) {
    const response = await env.ASSETS.fetch(base + 'prices.json')
    if (!response.ok) throw new Error('Missing baseline prices')
    const baseline = await response.json<History>()
    const result = await updatePortfolio(mergeSnapshot(baseline, saved), active, state.catalog.removals, now)
    snapshot = result.snapshot
    state.pricesAt = target
    state.attempts++
    state.missing = result.missing
    state.pending = result.pending
    await kv.put(snapshotKey, JSON.stringify(snapshot))
  }
  if (!snapshot) throw new Error('No portfolio snapshot')
  const archive = active.flatMap(company => {
    const entry = snapshot.retired[company.ticker]
    if (!entry) return []
    const { lastClose, filing } = entry.archive
    return [{ ticker: company.ticker, lastClose, filing, qualifies: screen(entry.quotes, company)?.reason === null }]
  })
  const csv = await env.ASSETS.fetch(base + 'screen.csv')
  const seeds = csv.ok ? (await csv.text()).split('\n').slice(1).map(s => s.split(',')[0]) : []
  const { succeeded, ...result } = await scan(state, now, seeds)
  const report = {
    updated: now.toISOString(), asOf: Object.values(snapshot.prices)[0]?.at(-1)?.[0],
    sources: state.catalog.sources, ...result, archive, pending: state.pending, missing: state.missing,
  }
  await kv.put('scan:v1', JSON.stringify(state))
  // A provider-wide outage cannot replace the last successful screen with
  // an empty list. The timestamp on the public report stays unchanged.
  if (succeeded) await kv.put(reviewKey, JSON.stringify(report))
  console.log(JSON.stringify({ event: 'coverage', ...report, candidates: result.candidates.length }))
  if (!succeeded || (refresh && state.missing.length && state.attempts >= 5))
    throw new Error('Incomplete market data. Check the coverage log for unavailable symbols.')
}

const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}
export default {
  async scheduled(event, env) {
    await run(env, new Date(event.scheduledTime))
  },
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
    if (pathname === root + 'review.json') {
      const report = await env.INDEX_DATA.get(reviewKey, 'stream')
      return new Response(report, { status: report ? 200 : 503, headers })
    }
    if (pathname === root + 'prices.json') {
      // Serve one consistent prices + removals snapshot to the app. Keep the
      // original ticker-to-history API for clients fetching the plain URL.
      try {
        if (request.headers.get('Accept') === 'application/vnd.ai-casualty-index+json') {
          const body = await env.INDEX_DATA.get(snapshotKey, 'stream')
          if (body) return new Response(body, { headers: { ...headers, Vary: 'Accept' } })
        } else {
          const snapshot = await env.INDEX_DATA.get<Snapshot>(snapshotKey, 'json')
          if (snapshot) return Response.json(snapshot.prices, { headers: { ...headers, Vary: 'Accept' } })
        }
      } catch (error) { console.error('Using baseline prices', String(error)) }
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
