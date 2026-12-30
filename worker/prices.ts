import type { History, Quote } from '../src/market.ts'

export type Requester = (url: string, init: RequestInit) => Promise<Response>
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function marketClock(now: Date) {
  const p = Object.fromEntries(eastern.formatToParts(now).map(({ type, value }) => [type, value]))
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

const iso = (d: Date) => d.toISOString().slice(0, 10)

// Regular US exchange holidays, plus the 2025 day of mourning. Unscheduled
// closures fail validation until confirmed, so a missing close cannot be skipped.
function tradingDay(day: string) {
  const date = new Date(day)
  const weekday = date.getUTCDay()
  if (!weekday || weekday === 6 || day === '2025-01-09') return false
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + 1
  const n = date.getUTCDate()
  if (weekday === 1 && (
    (month === 1 && n === 2) || // NYSE doesn't close on Dec 31 for a Saturday Jan 1.
    (month <= 2 && n >= 15 && n <= 21) ||
    (month === 5 && n >= 25) || (month === 9 && n <= 7)
  )) return false
  if (month === 11 && weekday === 4 && n >= 22 && n <= 28) return false
  if (month === 1 && n === 1) return false
  const observed = (d: number) => n === d || (weekday === 5 && n === d - 1) || (weekday === 1 && n === d + 1)
  if ((year >= 2022 && month === 6 && observed(19)) ||
      (month === 7 && observed(4)) || (month === 12 && observed(25))) return false

  // Gauss's Gregorian Easter algorithm for 1900–2099. Good Friday is two days earlier.
  if (weekday === 5 && (month === 3 || month === 4)) {
    const a = year % 19
    const d = (19 * a + 24) % 30
    const e = (2 * (year % 4) + 4 * (year % 7) + 6 * d + 5) % 7
    const correction = e === 6 && (d === 29 || (d === 28 && a > 10)) ? 7 : 0
    if (day === iso(new Date(Date.UTC(year, 2, 20 + d + e - correction)))) return false
  }
  return true
}

export function previousSession(day: string) {
  const cursor = new Date(day)
  if (iso(cursor) !== day) throw new Error('Invalid session date')
  do cursor.setUTCDate(cursor.getUTCDate() - 1)
  while (!tradingDay(iso(cursor)))
  return iso(cursor)
}

export function targetSession(now = new Date()) {
  const { day, time } = marketClock(now)
  return time >= '17:00' && tradingDay(day) ? day : previousSession(day)
}

export async function fetchJson(url: string, request: Requester = fetch): Promise<unknown> {
  const response = await request(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; AI-Casualty-Index/1.0; +https://co-dex.io/ai-casualty-index/)' },
    signal: AbortSignal.timeout(12_000),
    redirect: 'manual',
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error(`Price service HTTP ${response.status}`)
  }
  // Bound the decoded response, including when Content-Length is unavailable.
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = '', size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 6 * 1024 * 1024) {
      await reader.cancel()
      throw new Error('Oversized price response')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

async function feed(url: string, request: Requester) {
  const result = await fetchJson(url, request)
  if (!result || typeof result !== 'object' || !('data' in result) || !result.data)
    throw new Error('Missing price data')
  return result.data
}

function amount(raw: unknown) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw !== 'string' || !/^\$?[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw))
    throw new Error('Invalid quote')
  const n = Number(raw.replace(/[$,]/g, ''))
  if (!Number.isFinite(n)) throw new Error('Invalid quote')
  return n
}

// Some historical closes were rounded to cents. Allow half a cent of rounding.
const matches = (a: number, b: number) => Math.abs(a - b) <= 0.00500001

/** Fast path. The undated screener is only safe for one known closing session. */
export async function refreshBatch(prices: History, now = new Date(), request: Requester = fetch): Promise<History> {
  const target = targetSession(now)
  const previous = previousSession(target)
  const symbols = Object.keys(prices)
  if (symbols.every(s => prices[s].at(-1)?.[0] === target)) return prices
  const { day, time } = marketClock(now)
  if (tradingDay(day) && time >= '09:30' && time < '17:00') throw new Error('Unfinalized session')
  const api = 'https://api.nasdaq.com/api/'
  const market = await feed(api + 'market-info', request) as {
    clndr_dt: string; prevTrdDTRaw: string; isBusinessDay: boolean
  }
  if (market?.clndr_dt?.slice(0, 10) !== day || market.isBusinessDay !== tradingDay(day) ||
      market.prevTrdDTRaw?.slice(0, 10) !== previousSession(day))
    throw new Error('Stale or inconsistent Nasdaq calendar')
  if (symbols.some(s => ![target, previous].includes(prices[s].at(-1)?.[0] ?? '')))
    throw new Error('Missing trading sessions')

  const data = await feed(api + 'screener/stocks?tableonly=true&limit=10000&download=true', request) as {
    rows: { symbol: string; lastsale: string; netchange: string }[]
  }
  const next = { ...prices }
  const missing = new Set(symbols)
  for (const { symbol, lastsale, netchange } of data.rows) {
    if (!Object.hasOwn(prices, symbol)) continue
    if (!missing.delete(symbol)) throw new Error(`Duplicate quote for ${symbol}`)
    const close = amount(lastsale)
    const series = prices[symbol]
    const current = series.at(-1)![0] === target
    const prior = series.at(current ? -2 : -1)
    if (close <= 0 || prior?.[0] !== previous || !matches(close - amount(netchange), prior[1]) ||
        (current && !matches(close, series.at(-1)![1])))
      throw new Error(`Price discontinuity for ${symbol}`)
    if (!current) next[symbol] = [...series, [target, close]]
  }
  if (missing.size) throw new Error(`Missing Nasdaq quotes for ${[...missing].join(', ')}`)
  return next
}

async function dated(ticker: string, range: '3M' | '5Y', target: string, request: Requester) {
  if (!/^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(ticker)) throw new Error('Invalid symbol')
  const url = `https://stockanalysis.com/api/symbol/s/${ticker}/history?range=${range}`
  const rows = await feed(url, request) as { t: string; c: number }[]
  if (!Array.isArray(rows)) throw new Error(`No history for ${ticker}`)
  const history: Quote[] = []
  const seen = new Set<string>()
  for (const { t, c } of rows) {
    if (typeof t !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(t) || iso(new Date(t)) !== t || seen.has(t))
      throw new Error(`Invalid or duplicate session for ${ticker}`)
    if (t > target) continue
    const price = amount(c) // c is split-adjusted, a also adjusts for dividends.
    if (price <= 0) throw new Error(`Invalid close for ${ticker}`)
    history.push([t, price])
    seen.add(t)
  }
  if (!history.length) throw new Error(`Empty history for ${ticker}`)
  return history.sort(([a], [b]) => a < b ? -1 : 1)
}

/** Discovery and archival lookups can end before today's session. */
export function fetchHistory(ticker: string, now = new Date(), request: Requester = fetch): Promise<Quote[]> {
  return dated(ticker, '5Y', targetSession(now), request)
}

async function backfill(series: Quote[], ticker: string, target: string, request: Requester) {
  const [last, price] = series.at(-1)!
  if (last === target) return series
  const longGap = Date.parse(target) - Date.parse(last) > 85 * 86_400_000
  const rows = await dated(ticker, longGap ? '5Y' : '3M', target, request)
  const overlap = rows.findIndex(([date]) => date === last)
  if (overlap < 0 || !matches(price, rows[overlap][1]))
    throw new Error(`Missing overlap or split conflict at ${last}`)
  let expected = target
  for (let i = rows.length - 1; i > overlap; i--) {
    if (rows[i][0] !== expected) throw new Error(`Missing or unexpected session near ${expected}`)
    expected = previousSession(expected)
  }
  if (expected !== last) throw new Error(`Missing session ${expected}`)
  return series.concat(rows.slice(overlap + 1))
}

/** Return a staging snapshot. Publish only after all required symbols reach targetSession. */
export async function refreshChunk(
  prices: History, symbols: string[], now = new Date(), request: Requester = fetch,
): Promise<{ prices: History; errors: Record<string, string> }> {
  const selected = [...new Set(symbols)]
  if (selected.length > 40) throw new Error('At most 40 symbols per refresh chunk')
  const target = targetSession(now)
  const next = { ...prices }
  const errors: Record<string, string> = {}
  for (let i = 0; i < selected.length; i += 4) {
    await Promise.all(selected.slice(i, i + 4).map(async ticker => {
      try {
        if (!Object.hasOwn(prices, ticker) || !prices[ticker].length) throw new Error('No stored history')
        next[ticker] = await backfill(prices[ticker], ticker, target, request)
      } catch (error) {
        errors[ticker] = error instanceof Error ? error.message : 'Price service unavailable'
      }
    }))
  }
  return { prices: next, errors }
}
