import test from 'node:test'
import assert from 'node:assert/strict'
import { checkDelisting, discoverDelistings } from '../worker/delist.ts'
import archived from '../src/archived-prices.json' with { type: 'json' }
import type { Quote } from '../src/market.ts'

const asOf = '2026-12-29'
const live = { ticker: 'LPSN', name: 'LivePerson' }
const getty = { ticker: 'GETY', name: 'Getty Images' }

// Reduced records from Stock Analysis and the SEC. The discovery date, SEC
// reporting date, Form 25 date and exchange cutoff are not interchangeable.
function fixture(otc = false) {
  const company = otc ? getty : live
  const ticker = company.ticker
  const id = otc ? '0001898496' : '0001102993'
  const name = otc ? 'Getty Images Holdings, Inc.' : 'LivePerson, Inc.'
  const quotes = (otc ? archived.GETY : archived.LPSN) as Quote[]
  const data = quotes.slice(-7).reverse().map(([t, c]) => ({ t, c }))
  const exchange = otc ? '0000876661' : '0001354457'
  const filed = otc ? '2026-10-02' : '2026-09-04'
  const recent = {
    form: ['25-NSE', '8-K'],
    filingDate: [filed, otc ? '2026-10-01' : filed],
    reportDate: ['', otc ? '2026-09-29' : filed],
    items: ['', otc ? '3.01,8.01' : '2.01,3.01,3.03,5.01'],
    accessionNumber: [otc ? '0000876661-26-000814' : '0001354457-26-000857', ''],
  }
  const sec = {
    cik: id, name, tickers: otc ? ['GETYQ'] : [], exchanges: otc ? ['OTC'] : [], filings: { recent },
  }
  const info = otc
    ? 'info:{type:"any",symbol:"GETYQ",exchange:"OTCMKTS",nameFull:"Getty Images Holdings, Inc.",exchange_symbol:"GETYQ",archived:false,curr:{main:"USD"}}'
    : 'info:{type:"stocks",ticker:"LPSN",nameFull:"LivePerson, Inc.",exchange:"NASDAQ",state:"delisted",archived:true,notice:"Sep 4, 2026 - LPSN was delisted (reason: acquired by SOUN)",cik:"0001102993",curr:{main:"USD"}}'
  const xml = '<notificationOfRemoval><exchange><cik>' + exchange + '</cik></exchange><issuer><cik>' + id
    + '</cik></issuer><descriptionClassSecurity>Common Stock</descriptionClassSecurity><signatureDate>'
    + filed + '</signatureDate></notificationOfRemoval>'
  const source = {
    page: info + ',cols:["t","o","h","l","c","v"],v:[["' + data[0].t + '"]]',
    xml, sec, data, calls: [] as string[],
  }
  async function request(url: string) {
    source.calls.push(url)
    if (url === 'https://stockanalysis.com/stocks/' + ticker.toLowerCase() + '/history/') {
      if (otc) return new Response(null, { status: 301, headers: { Location: '/quote/otc/GETYQ/history/' } })
      return new Response(source.page)
    }
    if (url === 'https://stockanalysis.com/quote/otc/GETYQ/history/') return new Response(source.page)
    if (url === 'https://api.stockanalysis.com/api/symbol/s/' + ticker + '/history?range=1Y') {
      return Response.json({ data: source.data })
    }
    if (url === 'https://www.sec.gov/files/company_tickers_exchange.json') {
      return Response.json({ data: [[1898496, name, 'GETYQ', 'OTC']] })
    }
    if (url === 'https://data.sec.gov/submissions/CIK' + id + '.json') return Response.json(source.sec)
    if (url.endsWith('/primary_doc.xml')) return new Response(source.xml)
    throw new Error('Unexpected URL ' + url)
  }
  return { company, quotes, source, request, recent }
}

test('discovery is a dated signal only and fails visibly on provider changes', async () => {
  const body = 'date:"Sep 3, 2026",symbol:"$LPSN",name:"Liveperson Inc",' +
    'date:"Oct 2, 2026",symbol:"GETY",name:"Getty Images Holdings Inc",' +
    'date:"Dec 24, 2026",symbol:"!otc/UPLD",name:"Upland Software Inc",' +
    'date:"Jan 2, 2027",symbol:"$FUT",name:"Future"'
  const rows = await discoverDelistings(asOf, async () => new Response(body))
  assert.deepEqual(rows.map(r => r.ticker), ['LPSN', 'GETY', 'UPLD'])
  assert.equal(rows[2].laterTicker, 'UPLD')
  assert.equal(rows[1].date, '2026-10-02')
  await assert.rejects(discoverDelistings(asOf, async () => new Response('maintenance')))
})

test('merger uses the last Nasdaq trade, fills missing closes, and leaves stored prices intact', async () => {
  const { source, request, quotes } = fixture()
  const previous = quotes.slice(0, -2)
  const result = await checkDelisting(live, previous, asOf, request)
  assert.equal(result.status, 'confirmed')
  assert.equal(result.archive.exchange, 'Nasdaq')
  assert.equal(result.archive.lastClose, '2026-09-03')
  assert.equal(result.archive.laterTicker, undefined)
  assert.equal(result.archive.filing, 'https://www.sec.gov/Archives/edgar/data/1102993/000135445726000857/primary_doc.xml')
  assert.deepEqual(result.quotes, quotes)
  assert.equal(previous.length, quotes.length - 2)
  assert.equal(source.calls.length, 4)
})

test('Getty follows the OTC redirect for issuer identity, but stops before OTC trading', async () => {
  const { source, request, quotes } = fixture(true)
  const result = await checkDelisting(getty, quotes, asOf, request)
  assert.equal(result.status, 'confirmed')
  assert.equal(result.archive.exchange, 'NYSE')
  assert.equal(result.archive.lastClose, '2026-09-28')
  assert.equal(result.archive.laterTicker, 'GETYQ')
  assert.equal(result.archive.filing, 'https://www.sec.gov/Archives/edgar/data/1898496/000087666126000814/primary_doc.xml')
  assert.deepEqual(result.quotes.at(-1), ['2026-09-28', 0.0829])
  assert.equal(source.calls.length, 6)
})

test('missing quotes alone never imply removal, and an outage triggers review', async () => {
  const { source, request, quotes } = fixture()
  source.page = source.page.replace('state:"delisted",archived:true', 'state:"normal",archived:false')
  assert.equal((await checkDelisting(live, quotes.slice(0, -1), asOf, request)).status, 'none')
  assert.equal(source.calls.length, 1)
  const unavailable = async () => new Response('Unavailable', { status: 503 })
  assert.equal((await checkDelisting(live, quotes, asOf, unavailable)).status, 'review')
  const redirect = async () => new Response(null, { status: 301, headers: { Location: '/stocks/new/history/' } })
  assert.equal((await checkDelisting(live, quotes, asOf, redirect)).status, 'review')
})

test('reject reused tickers, unrelated issuers, future events and exchange transfers', async () => {
  const { source, request, quotes } = fixture()
  for (const company of [{ ...live, name: 'A Different Company' }, { ...live, cik: '1898496' }]) {
    assert.equal((await checkDelisting(company, quotes, asOf, request)).status, 'review')
  }
  assert.equal((await checkDelisting(live, quotes, '2026-09-03', request)).status, 'review')
  source.sec.exchanges = ['NYSE']
  source.sec.tickers = ['LPSN']
  assert.equal((await checkDelisting(live, quotes, asOf, request)).status, 'review')
  const otc = fixture(true)
  assert.equal((await checkDelisting(getty, otc.quotes, '2026-10-01', otc.request)).status, 'review')
})

test('insufficient confirmation or a gap in the final sessions goes to review', async () => {
  const changes: Array<(sample: ReturnType<typeof fixture>) => void> = [
    ({ recent }) => { recent.form[0] = '25' },
    ({ recent }) => { recent.items[1] = '2.01' },
    ({ recent }) => { recent.reportDate[1] = '2026-08-27' },
    ({ source }) => { source.sec.cik = '0001898496' },
    ({ source }) => { source.xml = source.xml.replace('Common Stock', 'Warrants to buy common stock') },
    ({ source }) => { source.xml = source.xml.replace('0001354457', '0000876661') },
    ({ source }) => { source.page = source.page.replace('2026-09-03', '2026-09-02') },
    ({ source }) => { source.data.splice(1, 1) },
    ({ source }) => { source.data[3].c *= 2 },
    ({ source }) => { source.data[0].c = 0 },
  ]
  for (const change of changes) {
    const sample = fixture()
    change(sample)
    const result = await checkDelisting(live, sample.quotes.slice(0, -2), asOf, sample.request)
    assert.equal(result.status, 'review', String(change))
  }
})
