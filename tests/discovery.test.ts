import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchLeads, fetchUniverse } from '../worker/discovery.ts'

test('Nasdaq discovery includes US-listed foreign issuers, deduplicates and orders the rotation', async () => {
  const issuer = { symbol: 'YEXT', name: 'Yext Common Stock', industry: 'Computer Software: Prepackaged Software' }
  const adr = { symbol: 'WIT', name: 'Wipro ADS', industry: 'EDP Services' }
  const rows = [
    issuer, { ...issuer, name: 'duplicate' }, { ...adr, country: 'India' },
    { ...issuer, symbol: 'PREF', name: 'Example Preferred Stock' },
    { ...issuer, symbol: 'XW', name: 'Example Warrants' },
    { ...issuer, symbol: 'XU', name: 'Example Units' },
    { ...issuer, symbol: 'BANK', industry: 'Major Banks' },
    { ...issuer, symbol: '../X' }, { ...issuer, symbol: 'ERR', name: 42 }, null,
  ]
  const universe = await fetchUniverse(async (url, init) => {
    assert.equal(new URL(url).host, 'api.nasdaq.com')
    assert.ok(init.signal)
    return Response.json({ data: { rows } })
  })
  assert.deepEqual(universe, [adr, issuer])
})

test('missing or empty Nasdaq results cannot replace the rotation', async () => {
  for (const response of [{}, { data: { rows: [] } }]) {
    await assert.rejects(fetchUniverse(async () => Response.json(response)), /Nasdaq/)
  }
})

// Synthetic SEC records exercise date, symbol and archive URL parsing.
const report = {
  _id: '0000123456-25-000112:press-release.htm',
  _source: {
    ciks: ['0000123456'], display_names: ['Sample Corp.  (SMPL)  (CIK 0000123456)'],
    form: '8-K', file_date: '2025-10-27', period_ending: '2025-10-21',
  },
}
const results = (...hits: unknown[]) => Response.json({ hits: { hits } })

test('older and recent SEC matches use filing dates and retain the most specific query per issuer and day', async () => {
  const requests: URL[] = []
  const recent = {
    _id: '0001193125-26-001234:ex99-1.pdf',
    _source: {
      ciks: ['0000067088'], display_names: ['Example Ltd.  (EX, EXABC)  (CIK 0000067088)'],
      form: '6-K', file_date: '2026-12-28',
    },
  }
  const leads = await fetchLeads('2026-12-29', async url => {
    const parsed = new URL(url)
    requests.push(parsed)
    return parsed.searchParams.get('q')?.includes('headwinds') ? results(report, recent) : results(report, report)
  })
  assert.equal(requests.length, 5)
  for (const { host, searchParams } of requests) {
    assert.equal(host, 'efts.sec.gov')
    assert.equal(searchParams.get('forms'), '8-K,6-K')
    assert.equal(searchParams.get('enddt'), '2026-12-29')
    assert.ok(searchParams.get('startdt')! < '2025-10-27')
  }
  assert.deepEqual(leads, [
    {
      symbol: 'EX', name: 'Example Ltd.', date: '2026-12-28', form: '6-K',
      url: 'https://www.sec.gov/Archives/edgar/data/67088/000119312526001234/ex99-1.pdf',
      strength: 'context', phrase: '"AI adoption" "headwinds"',
    },
    {
      symbol: 'SMPL', name: 'Sample Corp.', date: '2025-10-27', form: '8-K',
      url: 'https://www.sec.gov/Archives/edgar/data/123456/000012345625000112/press-release.htm',
      strength: 'specific', phrase: '"AI competition"',
    },
  ])
})

test('SEC discovery rejects invalid dates, unsafe document paths and mismatched or missing issuer identifiers', async () => {
  await assert.rejects(fetchLeads('2026-02-30', async () => results()), /Invalid discovery date/)
  const invalid = [
    { file_date: '2025-02-29' }, { file_date: '2027-01-01' }, { file_date: '2001-01-01' },
    { ciks: ['0000001111'] }, { display_names: ['Fund  (CIK 0000123456)'] }, { form: '10-K' },
  ].map(fields => ({ ...report, _source: { ...report._source, ...fields } }))
  const badPath = { ...report, _id: '0000123456-25-000112:../other.htm' }
  assert.deepEqual(await fetchLeads('2026-12-29', async () => results(null, {}, badPath, ...invalid)), [])
})

test('one SEC outage preserves other matches, a total outage differs from a valid empty search', async t => {
  t.mock.method(console, 'warn', () => {})
  let n = 0
  const leads = await fetchLeads('2026-12-29', async () => ++n === 1 ? new Response(null, { status: 500 }) : results(report))
  assert.equal(leads.length, 1)
  assert.equal(leads[0].phrase, '"AI disruption"')
  await assert.rejects(fetchLeads('2026-12-29', async () => Response.json({ timed_out: true, hits: { hits: [] } })), /failed/)
  assert.deepEqual(await fetchLeads('2026-12-29', async () => results()), [])
})
