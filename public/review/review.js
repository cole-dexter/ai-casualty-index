const byId = id => document.getElementById(id)
const count = (n, label, plural = label + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? label : plural}`
const percent = n => `${n < 0 ? '−' : n > 0 ? '+' : ''}${Math.abs(n).toFixed(2)}%`

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (className) node.className = className
  return node
}

function source(url, label) {
  if (typeof url === 'string' && URL.canParse(url)) {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
      const link = element('a', `${label} ↗`)
      link.href = parsed.href
      return link
    }
  }
  return element('span', `${label} · link unavailable`)
}

function company(row, events) {
  const article = element('article')
  const heading = element('div', null, 'line')
  const title = element('h3', row.ticker)
  const labels = [row.name !== row.ticker && row.name, row.former && 'delisting signal'].filter(Boolean)
  if (labels.length) title.append(element('span', labels.join(' · '), 'muted'))
  const change = element('span', '3Y ', 'three')
  change.append(element('strong', percent(row.threeYear), 'loss'))
  heading.append(title, change)
  article.append(heading)
  for (const event of events) {
    const line = element('p', null, 'event')
    line.append(
      element('span', `${event.from} → ${event.to}`),
      element('strong', percent(event.move), 'loss'),
      element('span', `${percent(event.since)} since start`, 'muted'),
    )
    article.append(line)
    const filing = event.filing
    if (filing) {
      const citation = element('p', null, 'filing')
      citation.append(source(filing.url, `${filing.form} · ${filing.date}`), element('span', filing.phrase))
      article.append(citation)
    }
  }
  article.append(element('p', `Down ≥20% over 3Y on ${row.downDays}/126 days · Last close ${row.lastClose} · Checked ${row.checked}`, 'muted'))
  return article
}

function group(id, candidates, matched) {
  let total = 0
  for (const row of candidates) {
    const events = row.events.filter(event => Boolean(event.filing) === matched)
    if (events.length) byId(id).append(company(row, events))
    total += events.length
  }
  byId(id + '-count').textContent = count(total, 'decline')
  if (!total) byId(id).append(element('p', 'None in the latest screen.'))
}

function render(data) {
  const { size, checked, candidates, errors, missing, archive, pending, sources } = data
  byId('as-of').textContent = `As of ${data.asOf}`
  for (const [n, label] of [[size, 'in pool'], [checked, 'checked in 7 days'], [candidates.length, 'for review']]) {
    const metric = element('span')
    metric.append(element('strong', n.toLocaleString('en-US')), ' ' + label)
    byId('stats').append(metric)
  }
  const issues = []
  if (missing?.length) issues.push(count(missing.length, 'delayed quote'))
  if (errors) issues.push(`${count(errors, 'price history', 'price histories')} unavailable at last check`)
  byId('errors').textContent = issues.join(' · ')
  group('matches', candidates, true)
  group('prices', candidates, false)
  for (const row of archive) {
    const listing = element('p', null, 'line listing')
    listing.append(
      element('strong', row.ticker),
      element('span', `Last close ${row.lastClose}`),
      element('span', row.qualifies ? 'Passed screen' : 'Outside screen'),
      source(row.filing, 'SEC filing'),
    )
    byId('archive').append(listing)
  }
  if (!archive.length) byId('archive').textContent = 'No confirmed delistings in this report.'
  if (pending.length) byId('pending').textContent = 'Awaiting confirmation · ' + pending.join(', ')
  byId('updated').textContent = 'Report updated ' + new Date(data.updated).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  for (const [name, date] of [['Nasdaq', sources.nasdaq], ['Industries', sources.industries], ['SEC', sources.sec], ['Delistings', sources.delistings]]) {
    byId('sources').append(element('span', `${name} · ${date || 'unavailable'}`))
  }
  byId('status').hidden = true
  byId('report').hidden = false
}

async function load() {
  byId('status').textContent = 'Loading the latest screen…'
  try {
    const response = await fetch('../review.json', { cache: 'no-cache', signal: AbortSignal.timeout(12000) })
    if (!response.ok) throw new Error()
    render(await response.json())
  } catch {
    byId('status').textContent = 'The screening report is unavailable. Please try again later.'
  }
}

load()
