import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { screen, type Quote } from '../src/market.ts'
import { mergeSnapshot, updatePortfolio } from '../worker/portfolio.ts'
import { emptyCatalog, findEvents, nextBatch, prospects } from '../worker/screening.ts'
import worker from '../worker/index.ts'

const now = new Date('2026-12-30T23:17:00Z')
const listings = [{ ticker: 'ONE', name: 'One' }, { ticker: 'TWO', name: 'Two' }]
const removals = [{ ticker: 'ONEQ', name: 'One', laterTicker: 'ONEQ', date: '2026-12-30' }]
const series: Quote[] = [['2026-12-28', 11], ['2026-12-29', 10]]
const original = { prices: { ONE: series, TWO: series }, retired: {} }
const archive = {
  exchange: 'NYSE', lastClose: '2026-12-29', laterTicker: 'ONEQ', summary: 'Exchange trading ended',
  filing: 'https://www.sec.gov/filing', prices: 'https://stockanalysis.com/prices',
} as const
const confirm = async () => ({ status: 'confirmed' as const, archive, quotes: series })
const refreshBatch = async prices => ({ ...prices, TWO: [...prices.TWO, ['2026-12-30', 9]] })
const refreshChunk = async () => { throw new Error('unexpected refresh') }

test('confirmed OTC transition leaves only the listed sessions and survives later deployments', async () => {
  const services = { checkDelisting: confirm, refreshBatch, refreshChunk }
  const { snapshot } = await updatePortfolio(original, listings, removals, now, services)
  assert.deepEqual(Object.keys(snapshot.prices), ['TWO'])
  assert.deepEqual(snapshot.retired.ONE, { archive, quotes: series })
  assert.equal(snapshot.prices.TWO.at(-1)[0], '2026-12-30')
  assert.deepEqual(mergeSnapshot(original.prices, snapshot), snapshot)
  assert.deepEqual(mergeSnapshot({ ...original.prices, NEW: series }, snapshot).prices.NEW, series)
  assert.deepEqual(original.prices.ONE, series)
})

test('an unconfirmed removal or individual quote failure keeps the last complete batch', async () => {
  const result = await updatePortfolio(original, listings, removals, now, {
    checkDelisting: async () => ({ status: 'review', reason: 'SEC filing pending' }),
    refreshBatch: async () => { throw new Error('missing quote') },
    refreshChunk: async prices => ({ prices: await refreshBatch(prices), errors: { ONE: 'stale' } }),
  })
  assert.deepEqual(result.snapshot, original)
  assert.deepEqual(result.pending, ['ONE'])
  assert.deepEqual(result.missing, ['ONE'])
})

test('a delisting missed by the feed is checked when history stops', async () => {
  const result = await updatePortfolio(original, listings, [], now, {
    checkDelisting: confirm,
    refreshBatch: async () => { throw new Error('missing quote') },
    refreshChunk: async prices => ({ prices: await refreshBatch(prices), errors: { ONE: 'stale' } }),
  })
  assert.deepEqual(result.missing, [])
  assert.equal(result.snapshot.retired.ONE.archive.exchange, 'NYSE')
  assert.deepEqual(Object.keys(result.snapshot.prices), ['TWO'])
})

const lead = {
  name: 'Example Inc', symbol: 'ABC', date: '2025-08-11', strength: 'specific' as const,
  url: 'https://www.sec.gov/example', phrase: 'AI disruption', form: '8-K' as const,
}

test('the rotation prioritizes filings, skips tracked symbols, retries errors and avoids starvation', () => {
  const catalog = emptyCatalog()
  catalog.leads = [lead]
  catalog.listings = [{ name: 'One', symbol: 'ONE', industry: 'Software' }]
  catalog.removals = [...removals, { ticker: 'OLD', name: 'Old', date: '2026-12-01' }]
  const pool = prospects(catalog, ['ABC', 'AAA', 'ONE', 'AAA'], new Set(['ONE']))
  assert.deepEqual(pool.map(c => c.ticker).sort(), ['AAA', 'ABC', 'OLD'])
  assert.equal(nextBatch(pool, {}, 1)[0].ticker, 'ABC')
  const checks = { ABC: { at: '2026-01-01', error: true } }
  assert.equal(nextBatch(pool, checks, 1)[0].ticker, 'AAA')
  assert.equal(nextBatch(pool, { ...checks, OLD: { at: '2026-01-03' }, AAA: { at: '2026-01-02' } }, 1)[0].ticker, 'ABC')
})

test('a filing near LivePerson’s selloff ranks the event but provides no automatic classification', () => {
  const { LPSN } = JSON.parse(readFileSync('src/archived-prices.json', 'utf8'))
  const prospect = { ticker: 'ABC', name: 'Example', leads: [lead], removal: '2026-09-04' }
  const result = findEvents(LPSN, prospect, '2026-12-30')!
  assert.equal(result.events[0].filing, lead)
  assert.equal(result.events[0].move, -18.94)
  assert.equal(result.events[0].since, -82.63)
  assert.equal(result.former, true)
  assert.equal('evidence' in result, false)
  const { from, to } = result.events[0]
  assert.equal(screen(LPSN, { selloff: [from, to], evidence: 'indirect' })?.reason, 'evidence')
  assert.equal(findEvents(LPSN.slice(-126), prospect, '2026-12-30'), undefined)
})

test('the GET endpoints serve one snapshot and never allow a public refresh', async () => {
  const json = JSON.stringify(original)
  const env = {
    INDEX_DATA: { get: async (key: string, type: string) => type === 'json' ? original : json },
    ASSETS: { fetch: async () => new Response('fallback') },
  }
  const path = 'https://co-dex.io/ai-casualty-index/prices.json'
  const req = new Request(path, { headers: { Accept: 'application/vnd.ai-casualty-index+json' } })
  assert.deepEqual(await (await worker.fetch(req, env)).json(), original)
  assert.deepEqual(await (await worker.fetch(new Request(path), env)).json(), original.prices)
  assert.equal((await worker.fetch(new Request(path, { method: 'POST' }), env)).status, 405)
  env.INDEX_DATA.get = async () => null
  assert.equal(await (await worker.fetch(req, env)).text(), 'fallback')
})
