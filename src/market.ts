export type Quote = [string, number]
export type History = Record<string, Quote[]>
export const periods = ['1M', '6M', 'YTD', '1Y', '3Y', '5Y'] as const
export type Period = (typeof periods)[number]

export function periodStart(end: string, period: Period) {
  const date = new Date(end)
  if (period === 'YTD') return date.getUTCFullYear() - 1 + '-12-31'
  const months = parseInt(period) * (period.endsWith('Y') ? 12 : 1)
  const day = date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth() - months, 1)
  const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
  date.setUTCDate(Math.min(day, monthEnd.getUTCDate()))
  return date.toISOString().slice(0, 10)
}

export function performance(quotes: Quote[], period: Period) {
  const [end, price] = quotes.at(-1)!
  const target = periodStart(end, period)
  const idx = quotes.findLastIndex(([date]) => date <= target)
  const points = quotes.slice(Math.max(0, idx))
  const change = 100 * (price / points[0][1] - 1)
  return { points, price, change, partial: idx < 0 }
}

export function drawdown(quotes: Quote[]) {
  let peak = quotes[0],
    high = peak,
    low = peak,
    change = 0
  for (const q of quotes) {
    if (q[1] > peak[1]) peak = q
    const drop = 100 * (q[1] / peak[1] - 1)
    if (drop < change) {
      change = drop
      high = peak
      low = q
    }
  }
  return { high, low, change }
}

export const money = (price: number) => '$' + price.toFixed(price < 0.1 ? 4 : 2)
export const percent = (value: number) =>
  (value < 0 ? '−' : value > 0 ? '+' : '') + Math.abs(value).toFixed(2) + '%'
const format = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})
export const displayDate = (iso: string) => format.format(new Date(iso))
