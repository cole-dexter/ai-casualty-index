import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import stocks from '../src/companies.json' with { type: 'json' }
import { drawdown, periodStart, performance, type History, type Quote, periods } from '../src/market.ts'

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

test('the peak must precede the trough', () => {
  const sample: Quote[] = [
    ['2024-01-02', 5],
    ['2024-01-03', 20],
    ['2024-01-04', 10],
    ['2024-01-05', 30],
  ]
  assert.deepEqual(drawdown(sample), { high: sample[1], low: sample[2], change: -50 })
})

test('every company has a source, logo, ordered price series and qualifying selloff', () => {
  const data: History = JSON.parse(readFileSync('public/prices.json', 'utf8'))
  assert.equal(new Set(stocks.map((s) => s.ticker)).size, stocks.length)
  assert.deepEqual(Object.keys(data).sort(), stocks.map(({ ticker }) => ticker).sort())
  assert.equal(new Set(Object.values(data).map(rows => rows.at(-1)?.[0])).size, 1, 'Incomplete trading day')
  for (const t of ['ADBE', 'HUBS', 'CHGG', 'UPWK', 'FVRR']) assert.ok(stocks.some((s) => s.ticker === t))
  for (const {
    ticker: t,
    url,
    note,
    selloff: [start, end],
  } of stocks) {
    const quotes = data[t]
    assert.ok(quotes.length && existsSync('public/logos/' + t + '.svg'), t)
    assert.ok(note && new URL(url).protocol === 'https:', t)
    assert.ok(
      quotes.every(([d, v], i) => v > 0 && Number.isFinite(v) && (i === 0 || quotes[i - 1][0] < d)),
      t,
    )
    const byDay = new Map(quotes)
    assert.ok(start < end && byDay.get(end)! / byDay.get(start)! <= 0.95, t)
    assert.ok(drawdown(quotes.filter(([d]) => d >= '2022-11-30')).change <= -20, t)
    for (const p of periods) assert.ok(Number.isFinite(performance(quotes, p).change), t)
  }
})
