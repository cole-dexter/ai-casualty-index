import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import stocks from '../src/companies.json' with { type: 'json' }
import { periodStart, performance, screen, type History, type Quote, periods } from '../src/market.ts'

test('periods honor month ends, leap years and holidays', () => {
  assert.equal(periodStart('2025-03-31', '1M'), '2025-02-28')
  assert.equal(periodStart('2024-02-29', '1Y'), '2023-02-28')
  assert.equal(periodStart('2024-02-29', 'YTD'), '2023-12-31')
  const sample: Quote[] = [
    ['2023-12-29', 50],
    ['2024-01-02', 25],
    ['2024-02-29', 75],
  ]
  assert.equal(performance(sample, 'YTD').change, 50)
  assert.equal(performance(sample, '5Y').partial, true)
  assert.equal(performance(sample, '1M').change, 200)
})

// Synthetic sessions start on Monday Jan 6. Only include the earlier prices
// needed to exercise the event and the rolling three-year comparisons.
const company = { selloff: ['2025-01-02', '2025-01-03'], evidence: 'specific' }
const repeat = (count: number, price: number) => Array<number>(count).fill(price)

function history(closes = repeat(126, 80), anchor = 100, eventEnd = 95): Quote[] {
  const quotes: Quote[] = [
    ['2022-01-03', anchor],
    [company.selloff[0], 100],
    [company.selloff[1], eventEnd],
  ]
  closes.forEach((price, i) => {
    const date = new Date(Date.UTC(2025, 0, 6 + i + 2 * Math.floor(i / 5)))
    quotes.push([date.toISOString().slice(0, 10), price])
  })
  return quotes
}

function excluded(quotes: Quote[], event = company) {
  const result = screen(quotes, event)
  assert.ok(result && typeof result.reason === 'string' && result.reason.trim())
  return result
}

test('both reported closes must exist in chronological order', () => {
  const [start, end] = company.selloff
  for (const selloff of [
    [end, start],
    [end, end],
    ['2025-01-01', end],
    [start, '2025-01-04'],
  ]) {
    assert.equal(screen(history(), { ...company, selloff }), null)
  }
})

test('exactly 5% event loss, 126 subsequent sessions, 63 down days and 20% losses qualify', () => {
  const result = screen(history([...repeat(63, 80.01), ...repeat(63, 80)]), company)
  assert.ok(result)
  assert.equal(result.reason, null)
  assert.equal(result.sessions, 126)
  assert.equal(result.downDays, 63)
  assert.ok(result.threeYear !== null && Math.abs(result.threeYear + 20) < 1e-10)
  assert.ok(Math.abs(result.sinceStart + 20) < 1e-10)
  assert.equal(result.recoveredOn, null)
})

test('short observation periods, small event losses and indirect evidence fail separately', () => {
  assert.equal(excluded(history(repeat(125, 80))).sessions, 125)
  excluded(history(repeat(126, 80), 100, 95.01))
  excluded(history(), { ...company, evidence: 'indirect' })
  assert.equal(screen(history(), { ...company, evidence: 'demand' })?.reason, null)
})

test('fractional dollar prices qualify at the exact thresholds', () => {
  const quotes = history(repeat(126, 0.28), 0.35, 1.33)
  quotes[1][1] = 1.4
  assert.equal(screen(quotes, company)?.reason, null)
  quotes.at(-1)![1] = 0.2801
  assert.equal(screen(quotes, company)?.reason, 'trend')
})

test('a temporary dip cannot qualify by counting closes before the last 126 sessions', () => {
  const quotes = history([...repeat(80, 70), ...repeat(64, 90), ...repeat(62, 70)])
  assert.equal(excluded(quotes).downDays, 62)
})

test('latest close must be down 20% against both independent baselines', () => {
  const mildThreeYearLoss = excluded(history([...repeat(125, 70), 80], 99))
  assert.equal(mildThreeYearLoss.downDays, 125)
  assert.ok(mildThreeYearLoss.threeYear !== null && mildThreeYearLoss.threeYear > -20)
  const mildEventLoss = excluded(history(repeat(126, 80.01), 110))
  assert.equal(mildEventLoss.downDays, 126)
  assert.ok(mildEventLoss.sinceStart > -20)
})

test('each close uses its own anniversary, rolling weekend dates back to Friday', () => {
  const quotes = history(repeat(126, 80), 90)
  // Only Apr 1–3, 2025 compare to the Friday high. The next Monday resets the baseline.
  quotes.splice(1, 0, ['2022-04-01', 100], ['2022-04-04', 90])
  assert.equal(excluded(quotes).downDays, 3)
})

test('partial history contributes no down days until a full three years are available', () => {
  const quotes = history()
  quotes.shift()
  const recent = excluded(quotes)
  assert.equal(recent.threeYear, null)
  assert.equal(recent.downDays, 0)
  quotes.unshift(['2022-04-04', 100])
  const partial = excluded(quotes)
  assert.notEqual(partial.threeYear, null)
  assert.equal(partial.downDays, 62)
})

test('a break resets the recovery streak, and a later crash cannot erase a sustained recovery', () => {
  const interrupted = [...repeat(19, 100), 99, ...repeat(19, 100)]
  const brief = screen(history([...interrupted, ...repeat(150, 70)]), company)
  assert.ok(brief)
  assert.equal(brief.recoveredOn, null)
  assert.equal(brief.reason, null)
  const quotes = history([...interrupted, 100, ...repeat(25, 105), ...repeat(150, 70)])
  const recovered = excluded(quotes)
  assert.equal(recovered.recoveredOn, '2025-02-28') // 40th synthetic session after the event.
  assert.equal(recovered.downDays, 126)
})

test('each reviewed company has evidence, a source, a logo and ordered closing prices', () => {
  const data: History = JSON.parse(readFileSync('public/prices.json', 'utf8'))
  const archived: History = JSON.parse(readFileSync('src/archived-prices.json', 'utf8'))
  assert.equal(new Set(stocks.map((s) => s.ticker)).size, stocks.length)
  assert.deepEqual(Object.keys(data).sort(), stocks.filter((s) => !s.archive).map((s) => s.ticker).sort())
  assert.deepEqual(Object.keys(archived).sort(), stocks.filter((s) => s.archive).map((s) => s.ticker).sort())
  const lastDates = Object.values(data).map((rows) => rows.at(-1)?.[0])
  assert.equal(new Set(lastDates).size, 1, 'Incomplete trading day')
  for (const stock of stocks) {
    const { ticker: t, url, note, source, evidence } = stock
    const quotes = stock.archive ? archived[t] : data[t]
    assert.ok(quotes.length && existsSync('public/logos/' + t + '.svg'), t)
    assert.ok(note && source && new URL(url).protocol === 'https:', t)
    for (const link of stock.related ?? []) {
      assert.ok(link.title && new URL(link.url).protocol === 'https:', t)
    }
    assert.ok(['specific', 'demand', 'indirect'].includes(evidence), t)
    assert.ok(
      quotes.every(([d, v], i) => v > 0 && Number.isFinite(v) && (i === 0 || quotes[i - 1][0] < d)),
      t,
    )
    const result = screen(quotes, stock)
    assert.ok(result, t)
    if (stock.archive) {
      assert.equal(quotes.at(-1)![0], stock.archive.lastClose)
      assert.equal(result.reason, null, 'Only qualifying former listings appear in the archive')
      for (const url of [stock.archive.transcript, stock.archive.filing, stock.archive.prices]) {
        assert.equal(new URL(url).protocol, 'https:')
      }
    }
    assert.ok(result.reason === null || result.reason.trim().length > 0, t)
    for (const p of periods) assert.ok(Number.isFinite(performance(quotes, p).change), t)
  }
})

test('Getty Images covers every NYSE session from the listing through the final close', () => {
  const { GETY }: History = JSON.parse(readFileSync('src/archived-prices.json', 'utf8'))
  const { ADBE }: History = JSON.parse(readFileSync('public/prices.json', 'utf8'))
  const sessions = ADBE.map(([d]) => d).filter((d) => d >= '2022-07-25' && d <= '2026-09-28')
  assert.deepEqual(GETY.map(([d]) => d), sessions)
  const event = screen(GETY, stocks.find((c) => c.ticker === 'GETY')!)!
  assert.deepEqual(GETY[event.start], ['2025-11-03', 1.96])
  assert.deepEqual(GETY[event.end], ['2025-11-04', 1.78])
  assert.deepEqual(GETY.at(-1), ['2026-09-28', 0.0829])
  assert.equal(event.sessions, 224)
  assert.equal(event.downDays, 126)
  assert.equal(event.recoveredOn, null)
  assert.equal(event.threeYear?.toFixed(2), '-98.69')
})

test('LivePerson covers five years through its last Nasdaq close, adjusted for its reverse split', () => {
  const { LPSN }: History = JSON.parse(readFileSync('src/archived-prices.json', 'utf8'))
  const { ADBE }: History = JSON.parse(readFileSync('public/prices.json', 'utf8'))
  const sessions = ADBE.map(([d]) => d).filter((d) => d >= '2021-09-03' && d <= '2026-09-03')
  assert.deepEqual(LPSN.map(([d]) => d), sessions)
  const event = screen(LPSN, stocks.find((c) => c.ticker === 'LPSN')!)!
  assert.deepEqual(LPSN[event.start], ['2025-08-11', 17.85])
  assert.deepEqual(LPSN[event.end], ['2025-08-12', 14.469])
  assert.deepEqual(LPSN.at(-1), ['2026-09-03', 3.1])
  assert.equal(event.sessions, 267)
  assert.equal(event.downDays, 126)
  assert.equal(event.recoveredOn, null)
  assert.equal(event.threeYear?.toFixed(2), '-95.00')
})
