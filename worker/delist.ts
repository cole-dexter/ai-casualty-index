import type { Quote } from '../src/market.ts'
import { previousSession } from './prices.ts'

type Company = { ticker: string; name: string; cik?: string }
type Fetcher = (url: string, init: RequestInit) => Promise<Response>
export type DelistingSignal = { ticker: string; name: string; date: string; laterTicker?: string }
export type DelistingArchive = {
  exchange: 'NYSE' | 'Nasdaq'
  lastClose: string
  laterTicker?: string
  summary: string
  filing: string
  prices: string
}
export type DelistingCheck =
  | { status: 'confirmed'; archive: DelistingArchive; quotes: Quote[] }
  | { status: 'review'; reason: string }
  | { status: 'none'; reason: string }

function requireMatch(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}

function iso(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().startsWith(day)
}

function within(day: string, start: string, days: number) {
  return iso(day) && start <= day && Date.parse(day) - Date.parse(start) <= days * 86400000
}

function calendarDate(date: string) {
  const [month, day, year] = date.split(/,? /)
  const number = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(month) + 1
  const result = [year, String(number).padStart(2, '0'), day?.padStart(2, '0')].join('-')
  requireMatch(iso(result), 'Unrecognized delisting date')
  return result
}

async function get(url: string, fetcher: Fetcher, ticker?: string): Promise<Response> {
  const response = await fetcher(url, {
    headers: { 'User-Agent': 'AI-Casualty-Index/1.0 (+https://github.com/cole-dexter/ai-casualty-index)' },
    signal: AbortSignal.timeout(10000),
    redirect: 'manual',
  })
  if (!response.ok) await response.body?.cancel()
  // Follow only the known US-to-OTC transition, never a new listed symbol.
  if (ticker && [301, 302, 307, 308].includes(response.status)) {
    const target = new URL(response.headers.get('Location') ?? '', url)
    requireMatch([ticker, ticker + 'Q'].some(t =>
      target.href === 'https://stockanalysis.com/quote/otc/' + t + '/history/'), 'Unexpected listing redirect')
    return get(target.href, fetcher)
  }
  requireMatch(response.ok, new URL(url).hostname + ' returned ' + response.status)
  return response
}

// One request for the rolling US removals list. A signal is a reason to check,
// never proof of removal or of the last trading session. OTC links can already
// use a successor ticker, which we keep intact instead of guessing an old one.
export async function discoverDelistings(asOf: string, fetcher: Fetcher = fetch): Promise<DelistingSignal[]> {
  requireMatch(iso(asOf), 'Invalid as-of date')
  const page = await (await get('https://stockanalysis.com/actions/delisted/', fetcher)).text()
  const rows = [...page.matchAll(/date:"([A-Z][a-z]{2} \d{1,2}, \d{4})",symbol:"(\$|!otc\/)?([A-Z][A-Z0-9.-]{0,9})",name:"([^"]+)"/g)]
  requireMatch(rows.length, 'Unrecognized Stock Analysis delistings list')
  const signals: DelistingSignal[] = []
  for (const [, stamp, kind, ticker, name] of rows) {
    const date = calendarDate(stamp)
    if (date <= asOf) signals.push({ ticker, name, date, ...(kind === '!otc/' && { laterTicker: ticker }) })
  }
  return signals
}

// Match actual names, not a substring or just a ticker that could be reassigned.
function issuer(name: string) {
  return name.toLowerCase().replace(/&amp;/g, '&').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^the /, '').replace(/(?: (?:inc|incorporated|corp|corporation|holdings?|co|ltd|limited|plc|group|llc|s a))+$/, '')
    .replaceAll(' ', '')
}

function cik(value: string | number) {
  requireMatch(/^\d{1,10}$/.test(String(value)) && Number(value) > 0, 'Missing or invalid SEC issuer ID')
  return String(value).padStart(10, '0')
}

type Submissions = {
  cik: string
  name: string
  tickers: string[]
  exchanges: string[]
  filings: { recent: {
    form: string[]
    filingDate: string[]
    reportDate: string[]
    items: string[]
    accessionNumber: string[]
  } }
}

async function otcIssuer(ticker: string, name: string, fetcher: Fetcher) {
  const response = await get('https://www.sec.gov/files/company_tickers_exchange.json', fetcher)
  const { data } = await response.json() as { data: [number, string, string, string][] }
  const matches = data.filter(([, company, symbol, exchange]) =>
    symbol === ticker && exchange === 'OTC' && issuer(name) === issuer(company))
  requireMatch(matches.length === 1, 'No unique SEC match for OTC successor')
  return cik(matches[0][0])
}

// Use the original US ticker's exchange series, including for OTC successors.
// Never guess a cutoff from an announcement date or truncate stored history.
async function finalHistory(ticker: string, quotes: Quote[], asOf: string, fetcher: Fetcher) {
  const response = await get('https://api.stockanalysis.com/api/symbol/s/' + ticker + '/history?range=1Y', fetcher)
  const { data } = await response.json() as { data: { t: string; c: number }[] }
  requireMatch(Array.isArray(data) && data.length >= 3, 'Missing listed close history')
  const prices = new Map<string, number>()
  let next = asOf
  for (const { t, c } of data) {
    requireMatch(iso(t) && t < next && Number.isFinite(c) && c > 0, 'Unfinished or invalid exchange history')
    prices.set(t, c)
    next = t
  }
  const recent = quotes.slice(-3)
  requireMatch(recent.length === 3 && recent.every(([date, close], i) => {
    const price = prices.get(date)
    return price !== undefined && (!i || recent[i - 1][0] < date)
      && Math.abs(price - close) <= (close < 1 ? 0.000051 : 0.005001)
  }), 'Listed prices disagree with stored history')
  const lastStored = recent[2][0]
  const additions = data.filter(row => row.t > lastStored).reverse().map(({ t, c }): Quote => [t, c])
  requireMatch(additions.every(([day], i) => previousSession(day) === (i ? additions[i - 1][0] : lastStored)),
    'Missing sessions in final exchange history')
  return { lastClose: data[0].t, history: quotes.concat(additions) }
}

async function verifyRemoval(id: string, name: string, laterTicker: string | undefined,
                             lastClose: string, asOf: string, fetcher: Fetcher) {
  const response = await get('https://data.sec.gov/submissions/CIK' + id + '.json', fetcher)
  const sec = await response.json() as Submissions
  requireMatch(cik(sec.cik) === id && issuer(sec.name) === issuer(name), 'SEC issuer mismatch')
  requireMatch(Array.isArray(sec.exchanges) && Array.isArray(sec.tickers)
    && sec.exchanges.length === sec.tickers.length
    && (laterTicker ? sec.tickers.length === 1 && sec.tickers[0] === laterTicker && sec.exchanges[0] === 'OTC'
      : sec.tickers.length === 0), 'SEC still reports an active listing or different successor')

  // Item 3.01 alone can be a warning or exchange transfer. Require a completed
  // exchange removal filing for this issuer's common shares in the same window.
  const f = sec.filings.recent
  const removal = f.form.findIndex((form, i) => form === '25-NSE'
    && within(f.filingDate[i], lastClose, 21) && f.filingDate[i] <= asOf)
  requireMatch(removal >= 0, 'No matching exchange Form 25-NSE')
  const event = f.form.some((form, i) => form === '8-K' && f.items[i].split(',').includes('3.01')
    && iso(f.reportDate[i]) && (f.reportDate[i] === lastClose || previousSession(f.reportDate[i]) === lastClose)
    && within(f.filingDate[i], f.reportDate[i], 8)
    && f.filingDate[i] <= asOf)
  requireMatch(event, 'No matching SEC Item 3.01 near the last listed close')
  const accession = f.accessionNumber[removal]
  requireMatch(/^\d{10}-\d{2}-\d{6}$/.test(accession), 'Invalid SEC filing number')
  const filing = 'https://www.sec.gov/Archives/edgar/data/' + Number(id) + '/' + accession.replaceAll('-', '') + '/primary_doc.xml'
  const xml = await (await get(filing, fetcher)).text()
  const exchangeId = xml.match(/<exchange>\s*<cik>(\d+)<\/cik>/)?.[1]
  const exchange = exchangeId === '0000876661' ? 'NYSE' : exchangeId === '0001354457' ? 'Nasdaq' : null
  const security = xml.match(/<descriptionClassSecurity>([^<]+)</)?.[1] ?? ''
  requireMatch(exchange && exchangeId && accession.startsWith(exchangeId) && xml.includes('<notificationOfRemoval>')
    && xml.match(/<issuer>\s*<cik>(\d+)<\/cik>/)?.[1] === id
    && xml.includes('<signatureDate>' + f.filingDate[removal] + '</signatureDate>')
    && /\b(?:common (?:stock|shares)|ordinary shares)\b/i.test(security)
    && !/warrant|preferred|units?|rights?|notes?|options?/i.test(security),
  'Could not verify exchange removal of common shares')
  return { exchange, filing } as const
}

export async function checkDelisting(company: Company, quotes: Quote[], asOf: string,
                                     fetcher: Fetcher = fetch): Promise<DelistingCheck> {
  try {
    const { ticker } = company
    requireMatch(iso(asOf) && /^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker), 'Invalid date or ticker')
    const url = 'https://stockanalysis.com/stocks/' + ticker.toLowerCase() + '/history/'
    const page = await (await get(url, fetcher, ticker)).text()
    // Read only the instrument descriptor, not related companies or headlines.
    const info = page.split('info:{type:"')[1]?.split('curr:{')[0] ?? ''
    const name = info.match(/\bnameFull:"([^"]+)"/)?.[1]
    const short = info.match(/\bname:"([^"]+)"/)?.[1]
    const symbol = info.match(/\b(?:ticker|exchange_symbol):"([^"]+)"/)?.[1]
    const exchange = info.match(/\bexchange:"([^"]+)"/)?.[1]
    const laterTicker = exchange === 'OTCMKTS' ? symbol : undefined
    requireMatch(name && symbol && issuer(company.name)
      && [issuer(name), issuer(short ?? '')].includes(issuer(company.name)), 'Possible ticker reuse or issuer change')
    requireMatch(symbol === ticker || (laterTicker && symbol === ticker + 'Q'), 'Changed ticker or unrelated successor')
    if (!laterTicker) {
      requireMatch(exchange === 'NYSE' || exchange === 'NASDAQ', 'Unrecognized listing exchange')
      if (info.includes('state:"normal",archived:false')) {
        return { status: 'none', reason: 'Still listed on ' + exchange }
      }
      requireMatch(info.includes('state:"delisted",archived:true'), 'No explicit delisting confirmation')
      const notice = info.match(/notice:"([^"]+)"/)?.[1]
      if (notice) requireMatch(notice.includes(' - ' + ticker + ' was delisted')
        && calendarDate(notice.split(' - ')[0]) <= asOf, 'Future or ambiguous delisting notice')
    }
    const pageId = info.match(/\bcik:"(\d+)"/)?.[1]
    const id = laterTicker && !pageId ? await otcIssuer(laterTicker, name, fetcher) : cik(pageId ?? '')
    requireMatch(!company.cik || cik(company.cik) === id, 'Unexpected SEC issuer ID')
    const { lastClose, history } = await finalHistory(ticker, quotes, asOf, fetcher)
    if (!laterTicker) {
      const firstRow = page.match(/cols:\["t"[^\]]*\],v:\[\["([\d-]+)"/)?.[1]
      requireMatch(firstRow === lastClose, 'Last exchange close is not confirmed on the history page')
    }
    const removal = await verifyRemoval(id, name, laterTicker, lastClose, asOf, fetcher)
    requireMatch(laterTicker || removal.exchange.toUpperCase() === exchange, 'Conflicting exchanges')
    const summary = removal.exchange + ' filed to remove ' + company.name + ' shares from trading. The last listed close was on ' + lastClose + '.'
      + (laterTicker ? ' Subsequent OTC trading under ' + laterTicker + ' is excluded.' : '')
    const prices = laterTicker ? 'https://stockanalysis.com/quote/otc/' + laterTicker + '/history/' : url
    return { status: 'confirmed', quotes: history, archive: {
      ...removal, lastClose, summary, prices, ...(laterTicker && { laterTicker }),
    } }
  } catch (error) {
    return { status: 'review', reason: error instanceof Error ? error.message : 'Delisting check unavailable' }
  }
}
