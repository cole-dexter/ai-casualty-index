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

export const observationDays = 126
export const recoveryDays = 20
export const minimumDownDays = observationDays / 2
const minimumLoss = 20

// The feeds store up to four decimal places. Compare integers so, for
// example, $0.35 to $0.28 counts as exactly a 20% loss.
function downAtLeast(price: number, baseline: number, percent: number) {
  return Math.round(price * 10000) * 100 <= Math.round(baseline * 10000) * (100 - percent)
}

// Use each day's own three-year comparison. A single high starting close
// should not turn an otherwise flat half-year into a sustained decline.
function persistentLosses(quotes: Quote[]) {
  let baseline = -1
  let downDays = 0
  for (const [day, price] of quotes.slice(-observationDays)) {
    const target = periodStart(day, '3Y')
    while (baseline + 1 < quotes.length && quotes[baseline + 1][0] <= target) baseline++
    if (baseline >= 0 && downAtLeast(price, quotes[baseline][1], minimumLoss)) downDays++
  }
  return downDays
}

export function screen(quotes: Quote[], company: { selloff: string[]; evidence: string }) {
  const [from, to] = company.selloff
  const start = quotes.findIndex(([day]) => day === from)
  const end = quotes.findIndex(([day]) => day === to)
  if (start < 0 || end <= start) return null

  const base = quotes[start][1]
  const trend = performance(quotes, '3Y')
  const threeYear = trend.partial ? null : trend.change
  const sinceStart = 100 * (trend.price / base - 1)
  const sessions = quotes.length - end - 1
  const downDays = persistentLosses(quotes)
  let recoveredOn: string | null = null
  let streak = 0
  for (let i = end + 1; i < quotes.length; i++) {
    streak = quotes[i][1] >= base ? streak + 1 : 0
    if (streak === recoveryDays) {
      recoveredOn = quotes[i][0]
      break
    }
  }

  function exclusion() {
    if (trend.partial) return 'history'
    if (!downAtLeast(trend.price, trend.points[0][1], minimumLoss)) return 'trend'
    if (recoveredOn) return 'recovery'
    if (company.evidence !== 'specific' && company.evidence !== 'demand') return 'evidence'
    if (!downAtLeast(quotes[end][1], base, 5)) return 'selloff'
    if (sessions < observationDays) return 'recent'
    if (!downAtLeast(trend.price, base, minimumLoss)) return 'baseline'
    if (downDays < minimumDownDays) return 'persistence'
    return null
  }
  return {
    reason: exclusion(),
    threeYear,
    sinceStart,
    sessions,
    downDays,
    recoveredOn,
    start,
    end,
  } as const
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
