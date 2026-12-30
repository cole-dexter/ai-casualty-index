import test from 'node:test'
import assert from 'node:assert/strict'
import type { History } from '../src/market.ts'
import { fetchHistory, fetchJson, previousSession, refreshBatch, refreshChunk, targetSession } from '../worker/prices.ts'

const friday = '2025-03-07'
const monday = '2025-03-10'
const now = new Date('2025-03-10T21:00:00Z')
const snapshot: History = { A: [[friday, 1250]], B: [[friday, 0.5001]] }
const market = { clndr_dt: monday + 'T00:00:00', prevTrdDTRaw: friday, isBusinessDay: true }
const screener = [
  { symbol: 'A', lastsale: '$1,200.25', netchange: '-49.75' },
  { symbol: 'B', lastsale: '$0.5101', netchange: '+0.0100' },
]
const nasdaq = (rows = screener, calendar = market) => async (url: string) =>
  Response.json({ data: url.endsWith('/market-info') ? calendar : { rows } })
const history = (...quotes: [string, number][]) => async () =>
  Response.json({ data: quotes.map(([t, c]) => ({ t, c, a: 1 })) })

test('5 pm Eastern cutoff follows DST, holidays and exchange observances', () => {
  for (const [instant, expected] of [
    ['2025-03-07T21:59Z', '2025-03-06'],
    ['2025-03-07T22:00Z', friday],
    ['2025-03-10T20:59Z', friday],
    ['2025-03-10T21:00Z', monday],
    ['2025-04-20T23:00Z', '2025-04-17'], // Good Friday and Easter weekend
    ['2025-01-09T23:00Z', '2025-01-08'], // Day of mourning
    ['2026-07-03T23:00Z', '2026-07-02'],
    ['2022-01-01T00:15Z', '2021-12-31'],
  ]) assert.equal(targetSession(new Date(instant)), expected)
})

test('verified bulk closes are immutable and repeated runs need no requests', async () => {
  const next = await refreshBatch(snapshot, now, nasdaq())
  assert.deepEqual(next.A.at(-1), [monday, 1200.25])
  assert.deepEqual(next.B.at(-1), [monday, 0.5101])
  assert.deepEqual(snapshot.A, [[friday, 1250]])
  const fail = async () => assert.fail('unnecessary network request')
  assert.equal(await refreshBatch(next, now, fail), next)
})

test('before the open the prior session is final, during trading the batch is ambiguous', async () => {
  const calendar = { ...market, clndr_dt: '2025-03-11', prevTrdDTRaw: monday }
  const morning = await refreshBatch(snapshot, new Date('2025-03-11T13:29Z'), nasdaq(screener, calendar))
  assert.equal(morning.A.at(-1)?.[0], monday)
  assert.equal(previousSession(monday), friday)
  await assert.rejects(refreshBatch(snapshot, new Date('2025-03-11T13:30Z'), nasdaq()), /Unfinalized/)
})

test('reject stale calendars, missed sessions, and missing, conflicting or invalid quotes', async () => {
  await assert.rejects(refreshBatch(snapshot, now, nasdaq(screener, { ...market, clndr_dt: friday })), /calendar/)
  const missed: History = { A: [['2025-03-06', 1250]] }
  await assert.rejects(refreshBatch(missed, now, nasdaq()), /sessions/)
  for (const rows of [
    screener.slice(0, 1),
    [...screener, screener[0]],
    [screener[0], { ...screener[1], netchange: '0.1' }],
    [screener[0], { ...screener[1], lastsale: 'NaN' }],
    [screener[0], { ...screener[1], lastsale: '$0' }],
  ]) await assert.rejects(refreshBatch(snapshot, now, nasdaq(rows)))
  assert.equal(snapshot.A.length, 1)
})

test('the batch accepts a completed staging symbol, but rejects a revision', async () => {
  const staged: History = { ...snapshot, A: [...snapshot.A, [monday, 1200.25]] }
  assert.deepEqual(await refreshBatch(staged, now, nasdaq()), await refreshBatch(snapshot, now, nasdaq()))
  staged.A[1][1] = 1201
  await assert.rejects(refreshBatch(staged, now, nasdaq()), /discontinuity/)
})

test('backfill spans a holiday, ignores intraday data and uses closes excluding dividends', async () => {
  const before: History = { A: [['2025-04-16', 100]] }
  const request = history(['2025-04-22', 90], ['2025-04-21', 95], ['2025-04-17', 97], ['2025-04-16', 100])
  const intraday = new Date('2025-04-22T20:59Z')
  const result = await refreshChunk(before, ['A'], intraday, request)
  assert.deepEqual(result.errors, {})
  assert.deepEqual(result.prices.A, [['2025-04-16', 100], ['2025-04-17', 97], ['2025-04-21', 95]])
  assert.equal(before.A.length, 1)
})

test('backfill refuses a split mismatch, gaps, duplicate dates, stale data and bad closes', async () => {
  const before: History = { A: [['2025-03-06', 100]] }
  for (const request of [
    history(['2025-03-06', 50], [friday, 55], [monday, 60]),
    history(['2025-03-06', 100], [monday, 60]),
    history(['2025-03-06', 100], [friday, 60], [friday, 60], [monday, 60]),
    history(['2025-03-06', 100], [friday, 60]),
    history(['2025-03-06', 100], [friday, 0], [monday, 60]),
  ]) {
    const result = await refreshChunk(before, ['A'], now, request)
    assert.ok(result.errors.A)
    assert.deepEqual(result.prices, before)
  }
})

test('a provider failure isolates that symbol and leaves the successful staged work reusable', async () => {
  const seen: string[] = []
  const first = await refreshChunk(snapshot, ['A', 'B', 'A'], now, async (url, init) => {
    seen.push(url)
    assert.ok(init.signal)
    return url.includes('/B/') ? new Response(null, { status: 403 }) : history([friday, 1250], [monday, 1201])()
  })
  assert.equal(seen.length, 2)
  assert.match(first.errors.B, /403/)
  assert.deepEqual(first.prices.B, snapshot.B)
  assert.deepEqual(first.prices.A.at(-1), [monday, 1201])
  const retry = await refreshChunk(first.prices, ['A', 'B'], now, history([friday, 0.5001], [monday, 0.61]))
  assert.deepEqual(retry.errors, {})
  assert.deepEqual(retry.prices.B.at(-1), [monday, 0.61])
  assert.equal(retry.prices.A, first.prices.A)
})

test('discovery returns dated five-year history even for a former listing', async () => {
  const rows = await fetchHistory('OLD', now, async url => {
    assert.match(url, /\/OLD\/history\?range=5Y$/)
    return history(['2024-01-03', 100], ['2024-01-02', 99])()
  })
  assert.deepEqual(rows, [['2024-01-02', 99], ['2024-01-03', 100]])
  await assert.rejects(fetchHistory('../OLD', now, history()), /Invalid symbol/)
})

test('limit external calls per chunk and reject unexpectedly large feeds', async () => {
  const symbols = Array.from({ length: 41 }, (_, i) => 'S' + i)
  await assert.rejects(refreshChunk(snapshot, symbols, now, history()), /40 symbols/)
  const oversize = async () => new Response(new Uint8Array(6 * 1024 * 1024 + 1))
  await assert.rejects(fetchJson('https://test.invalid/', oversize), /Oversized/)
})
