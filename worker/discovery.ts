import { fetchJson, type Requester } from './prices.ts'

export type Company = { symbol: string; name: string; industry: string }
export type Lead = {
  symbol: string
  name: string
  date: string
  url: string
  form: '8-K' | '6-K'
  phrase: string
  // Ranks the search terms only. A match is never evidence of causation.
  strength: 'specific' | 'context'
}

// Nasdaq classifies education under Other Consumer Services, cloud providers
// under EDP Services and travel platforms under Transportation Services.
const industries = new Set([
  'Advertising', 'Books', 'Business Services', 'Computer Manufacturing',
  'Computer peripheral equipment', 'Diversified Commercial Services', 'EDP Services',
  'Finance: Consumer Services', 'Movies/Entertainment', 'Newspapers/Magazines',
  'Other Consumer Services', 'Professional Services', 'Publishing', 'Real Estate',
  'Specialty Insurers', 'Transportation Services',
])
const excluded = /\b(?:warrants?|rights?|units?|preferred|preference|notes?|debentures?|funds?|ETFs?|ETNs?)\b/i

export async function fetchUniverse(request: Requester = fetch): Promise<Company[]> {
  const url = 'https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&download=true'
  const feed = await fetchJson(url, request) as { data?: { rows?: Company[] } }
  const rows = feed?.data?.rows
  if (!Array.isArray(rows)) throw new Error('Invalid Nasdaq screener response')
  const companies = new Map<string, Company>()
  for (const row of rows) {
    if (typeof row?.symbol !== 'string' || typeof row.name !== 'string' || typeof row.industry !== 'string') continue
    const industry = row.industry.trim()
    if (!industries.has(industry) && !industry.startsWith('Computer Software')) continue
    const symbol = row.symbol.trim()
    const name = row.name.trim()
    if (!/^[A-Z]{1,5}$/.test(symbol) || !name || excluded.test(name) || companies.has(symbol)) continue
    companies.set(symbol, { symbol, name, industry })
  }
  if (!companies.size) throw new Error('No matching companies in Nasdaq screener')
  return [...companies.values()].sort((a, b) => a.symbol.localeCompare(b.symbol))
}

// Keep a second, independent listing source. A rejected Nasdaq request
// should not prevent newly listed companies from entering the rotation.
const groups = [
  'software-application', 'software-infrastructure', 'information-technology-services',
  'advertising-agencies', 'publishing', 'internet-content-and-information',
  'specialty-business-services', 'consulting-services', 'education-and-training-services',
  'staffing-and-employment-services', 'travel-services', 'financial-data-and-stock-exchanges',
  'health-information-services', 'real-estate-services', 'computer-hardware', 'credit-services',
  'insurance-brokers', 'insurance-specialty', 'entertainment', 'internet-retail',
]

export type IndustryFeeds = Record<string, { date: string; companies: Company[] }>

async function industryPage(industry: string, request: Requester) {
  const response = await request('https://stockanalysis.com/stocks/industry/' + industry + '/', {
    headers: { 'User-Agent': 'AI-Casualty-Index/1.0 (+https://github.com/cole-dexter/ai-casualty-index)' },
    signal: AbortSignal.timeout(10000), redirect: 'manual',
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('Industry service HTTP ' + response.status)
  }
  const html = await response.text()
  // Parse the stock table only. Ignore related links, ads and other tables.
  const start = html.indexOf('path:"' + industry + '"')
  const table = html.slice(start).match(/data:\{columns:\["s","n",[^\]]+\],rows:\[(.*?)\],noStart:1\},resultsCount:(\d+)/s)
  if (start < 0 || !table) throw new Error('Unrecognized industry table')
  const companies = new Map<string, Company>()
  for (const [, symbol, raw] of table[1].matchAll(/\["([A-Z]{1,5})","([^"\\]{1,200})",/g)) {
    const name = raw.trim()
    if (name && !excluded.test(name)) companies.set(symbol, { symbol, name, industry })
  }
  // Allow for share classes and other unsupported tickers, but never
  // replace a good list with a truncated or paginated first page.
  if (!companies.size || companies.size < Number(table[2]) * 0.8)
    throw new Error('Incomplete industry table')
  return [...companies.values()]
}

export async function refreshIndustries(feeds: IndustryFeeds, day: string, request: Requester = fetch) {
  // Independent dates let a retry skip every group that already succeeded.
  for (const industry of groups) {
    if (feeds[industry]?.date === day) continue
    try {
      feeds[industry] = { date: day, companies: await industryPage(industry, request) }
    } catch (error) {
      console.warn('Industry listings unavailable', industry, String(error))
    }
  }
  return groups.every(group => feeds[group]?.date === day)
}

const searches = [
  ['"AI competition"', 'specific'],
  ['"AI disruption"', 'specific'],
  ['"AI adoption" "headwinds"', 'context'],
  ['"AI" "billable hours"', 'context'],
  ['"ChatGPT" "subscribers"', 'context'],
] as const

function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

type Hit = {
  _id?: string
  _source?: { form?: string; file_date?: string; display_names?: string[]; ciks?: string[] }
}

function filing(hit: Hit, start: string, end: string) {
  const source = hit?._source
  const date = source?.file_date
  const form = source?.form
  if (!validDate(date) || date < start || date > end || (form !== '8-K' && form !== '6-K')) return
  const issuer = source?.display_names?.[0]
  if (typeof issuer !== 'string' || typeof hit._id !== 'string') return
  const match = /^(.+?)\s+\(([A-Z]{1,5})(?:, [A-Z.-]+)*\)\s+\(CIK (\d{10})\)$/.exec(issuer)
  const doc = /^(\d{10}-\d{2}-\d{6}):([\w-][\w.-]{0,180}\.(?:html?|pdf|txt))$/i.exec(hit._id)
  if (!match || !doc || match[3] !== source?.ciks?.[0]) return
  const url = `https://www.sec.gov/Archives/edgar/data/${Number(match[3])}/${doc[1].replaceAll('-', '')}/${doc[2]}`
  return { symbol: match[2], name: match[1].trim(), date, url, form } as const
}

// Search current reports, including earnings exhibits. Use the public filing
// date, never the period end. Review the filing session and next session for
// after-hours releases. The price screen counts the actual elapsed sessions.
export async function fetchLeads(asOf: string, request: Requester = fetch): Promise<Lead[]> {
  if (!validDate(asOf) || asOf < '2023-01-01') throw new Error('Invalid discovery date')
  const startdt = `${Math.max(2023, Number(asOf.slice(0, 4)) - 4)}-01-01`
  const leads = new Map<string, Lead>()
  let successful = 0
  // One page per search, sequentially. More specific terms take precedence
  // when the same issuer files multiple exhibits or matches several searches.
  for (const [phrase, strength] of searches) {
    const params = new URLSearchParams({ q: phrase, forms: '8-K,6-K', dateRange: 'custom', startdt, enddt: asOf })
    try {
      const url = `https://efts.sec.gov/LATEST/search-index?${params}`
      const result = await fetchJson(url, request) as { timed_out?: boolean; hits?: { hits?: Hit[] } }
      const hits = result?.hits?.hits
      if (result?.timed_out || !Array.isArray(hits)) throw new Error('Invalid SEC search response')
      successful++
      for (const hit of hits) {
        const lead = filing(hit, startdt, asOf)
        if (!lead) continue
        const key = `${lead.symbol}:${lead.date}`
        if (!leads.has(key)) leads.set(key, { ...lead, phrase, strength })
      }
    } catch (error) {
      console.warn('SEC discovery search failed', phrase, error)
    }
  }
  if (!successful) throw new Error('All SEC discovery searches failed')
  return [...leads.values()].sort((a, b) => b.date.localeCompare(a.date) || a.symbol.localeCompare(b.symbol))
}
