import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  BookOpen,
  ChevronDown,
  Download,
  House,
  LayoutGrid,
  List,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react'
import {
  displayDate,
  minimumDownDays,
  money,
  observationDays,
  percent,
  periods,
  performance,
  recoveryDays,
  screen,
  type Period,
  type History,
  type Quote,
} from './market'
import universe from './companies.json'
import type { Snapshot } from '../worker/portfolio'
import archivedPrices from './archived-prices.json?raw'
import { Chart } from './Chart'
import '@fontsource-variable/jetbrains-mono'
import './style.css'

type RecordEntry = (typeof universe)[number]
type Archive = Omit<NonNullable<RecordEntry['archive']>, 'transcript'> & { transcript?: string }
type Stock = Omit<RecordEntry, 'archive'> & {
  archive?: Archive
  quotes: Quote[]
  assessment: NonNullable<ReturnType<typeof screen>>
}
type Selection = Stock & ReturnType<typeof performance>
const archived: History = JSON.parse(archivedPrices)
const evidenceLabel = (stock: Stock) =>
  stock.evidence === 'demand' ? 'Reported impact' : 'Investor concern'
const query = new URLSearchParams(location.search)
const sortFields = { name: 'Company', price: 'Price', change: 'Change' }
const evidenceFilters = { '': 'All evidence', demand: 'Reported impact', specific: 'Investor concern' }
type Column = keyof typeof sortFields
type Sort = { field: Column; reverse: boolean }
function SortHeader({
  sort,
  setSort,
  period,
}: {
  sort: Sort | null
  setSort: (sort: Sort | null) => void
  period: Period
}) {
  function column(field: Column) {
    const active = sort?.field === field
    const Icon = !active ? ArrowUpDown : sort.reverse ? ArrowDown : ArrowUp
    return (
      <button
        aria-pressed={active}
        onClick={() => {
          if (!active) setSort({ field, reverse: false })
          else setSort(sort.reverse ? null : { field, reverse: true })
        }}
      >
        {sortFields[field]} <Icon size={13} />
      </button>
    )
  }
  return (
    <div className="list-head">
      {column('name')}
      <span>{period} trend</span>
      <div>
        {column('price')}
        {column('change')}
      </div>
    </div>
  )
}

const defaultRange = '3Y'
const initialRange = periods.find((p) => p === query.get('range')) || defaultRange

function Theme() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const label = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode'
  useEffect(() => {
    // A saved theme can override the device setting used before the app loads.
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = dark ? '#000000' : '#ffffff'
    }
  }, [dark])
  return (
    <button
      className="theme"
      aria-label={label}
      title={label}
      onClick={() => {
        const theme = dark ? 'light' : 'dark'
        const root = document.documentElement
        root.classList.add('switching-theme')
        root.dataset.theme = theme
        setTimeout(() => root.classList.remove('switching-theme'), 180)
        try {
          localStorage.setItem('codex-theme', theme)
        } catch {}
        setDark(!dark)
      }}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}

function RepositoryLink() {
  return (
    <a
      className="github-link"
      href="https://github.com/cole-dexter/ai-casualty-index"
      target="_blank"
      rel="noreferrer"
      aria-label="GitHub repository"
      title="GitHub repository"
    >
      <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path
          className="github-mark"
          d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
        />
        <g className="git-branch" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="4" cy="3" r="2" />
          <circle cx="4" cy="13" r="2" />
          <path d="M4 5v6" />
          <path className="git-fork" pathLength="1" d="M4 11C4 7 12 10 12 5" />
          <circle className="git-tip" cx="12" cy="3" r="2" />
        </g>
      </svg>
    </a>
  )
}

function Ranges({ period, select }: { period: Period | null; select: (value: Period) => void }) {
  return (
    <div className="ranges" role="group" aria-label="Chart time range">
      {periods.map((p) => (
        <button key={p} aria-pressed={period === p} onClick={() => select(p)}>
          {p}
        </button>
      ))}
    </div>
  )
}

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Record<string, string>
  onChange: (value: string) => void
}) {
  return (
    <div className="filter" data-label={options[value]}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}

function Identity({ stock }: { stock: Stock }) {
  return (
    <div className="identity">
      <img
        className="mark"
        src={import.meta.env.BASE_URL + 'logos/' + stock.ticker + '.svg'}
        alt=""
        width="34"
        height="34"
      />
      <div className="company-name">
        <h2>{stock.name}</h2>
        <div className="ticker">{stock.ticker}</div>
      </div>
    </div>
  )
}

function ListingHistory({ archive }: { archive: NonNullable<Stock['archive']> }) {
  return (
    <section className="listing-history">
      <h3>Last {archive.exchange} close · {displayDate(archive.lastClose)}</h3>
      <p>{archive.summary}</p>
      <div className="sources">
        {archive.transcript && (
          <a href={archive.transcript} target="_blank" rel="noreferrer">
            Earnings call <ArrowUpRight size={15} />
          </a>
        )}
        <a href={archive.filing} target="_blank" rel="noreferrer">
          SEC filing <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  )
}

function Price({ stock }: { stock: Selection }) {
  return (
    <div className="price">
      <strong>
        {money(stock.price)} <span className="unit">USD</span>
      </strong>
      <span className="change">
        {stock.change < 0 ? <ArrowDownRight /> : stock.change > 0 ? <ArrowUpRight /> : null}
        {percent(stock.change)}
      </span>
    </div>
  )
}

function Card({ stock, list, open }: { stock: Selection; list: boolean; open: () => void }) {
  return (
    <article onClick={open} className={'stock ' + (stock.change < 0 ? 'down' : 'up')}>
      <Identity stock={stock} />
      <Price stock={stock} />
      <Chart points={stock.points} name={stock.name} mode={list ? 'line' : 'card'} />
      {stock.partial && <span className="partial">since listing</span>}
      <button className="details" aria-label={'View ' + stock.name + ' details'}>
        <ArrowUpRight size={18} />
      </button>
    </article>
  )
}

function Modal({
  close,
  children,
  label,
  heading,
}: {
  close: () => void
  children: ReactNode
  label: string
  heading?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-content">
        <div className={heading ? 'modal-heading' : undefined}>
          {heading}
          <button className="close" aria-label="Close" onClick={close} autoFocus>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function CompanyDetails({ company, initial }: { company: Stock; initial: Period }) {
  const [period, select] = useState(initial)
  const [eventView, setEventView] = useState(false)
  const { quotes, ticker, note, source, date, url, selloff, assessment, archive } = company
  const [from, to] = selloff
  const { start, end, sinceStart, threeYear, downDays } = assessment
  const move = 100 * (quotes[end][1] / quotes[start][1] - 1)
  const stock = { ...company, ...performance(quotes, period) }
  const points = eventView ? quotes.slice(start) : stock.points
  const view = eventView ? { ...stock, change: sinceStart } : stock
  return (
    <div className={view.change < 0 ? 'down' : 'up'}>
      <Identity stock={stock} />
      {archive && (
        <p className="archive-label">
          Former {archive.exchange} listing · through {displayDate(archive.lastClose)}
          {archive.laterTicker && ' · later traded as ' + archive.laterTicker}
        </p>
      )}
      <div className="detail-bar">
        <Price stock={view} />
        <Ranges
          period={eventView ? null : period}
          select={(value) => {
            select(value)
            setEventView(false)
          }}
        />
      </div>
      <Chart
        key={eventView ? 'event' : period}
        points={points}
        mode="full"
        name={stock.name}
        highlight={eventView ? selloff : undefined}
      />
      <div className="caption">
        {eventView ? 'Selloff shaded · ' : stock.partial ? 'Since listing · ' : ''}
        {displayDate(points[0][0])} – {displayDate(points.at(-1)![0])} · USD
      </div>
      <section>
        <div className="event-heading">
          <h3>
            Since the selloff began <span className="loss">{percent(sinceStart)}</span>
          </h3>
          <button
            aria-pressed={eventView}
            onClick={(e) => {
              setEventView(!eventView)
              e.currentTarget.closest('dialog')?.scrollTo(0, 0)
            }}
          >
            {eventView ? 'Back to ' + period : 'Show on chart'}
          </button>
        </div>
        <p>
          Shares closed at {money(quotes[start][1])} on {displayDate(from)}. The three-year return
          {archive ? ' at the final close was ' : ' is '}
          {percent(threeYear!)}. It was −20% or worse on{' '}
          {downDays} of the last {observationDays} trading days.
        </p>
      </section>
      <section>
        <h3>
          Reported selloff <span className="loss">{percent(move)}</span>
        </h3>
        <p className="dates">
          {displayDate(from)} – {displayDate(to)} · {evidenceLabel(company)}
        </p>
        <p>{note}</p>
        <div className="sources">
          <a href={url} target="_blank" rel="noreferrer">
            {source} · {displayDate(date)} <ArrowUpRight size={15} />
          </a>
          {company.related?.map(({ title, url }) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {title} <ArrowUpRight size={15} />
            </a>
          ))}
          <a
            href={archive?.prices ?? 'https://finance.yahoo.com/quote/' + ticker + '/history/'}
            target="_blank"
            rel="noreferrer"
          >
            Price history <ArrowUpRight size={15} />
          </a>
        </div>
      </section>
      {archive && <ListingHistory archive={archive} />}
    </div>
  )
}

function Methodology({
  count,
  listedCount,
  former,
  visible,
  period,
}: {
  count: number
  listedCount: number
  former: number
  visible: Selection[]
  period: Period
}) {
  return (
    <div className="method">
      <p className="method-count">
        {count} of {listedCount} current listings qualify
        {former > 0 && <span> · {former} former {former === 1 ? 'listing' : 'listings'}</span>}
      </p>
      <section>
        <h3>Which declines count?</h3>
        <dl>
          <dt>Selloff</dt>
          <dd>
            A disclosure or report links a drop of at least 5% to an AI risk specific to the
            company. A sector dip alone is insufficient. We use the prior close for a one-day
            drop or the window in the report.
          </dd>
          <dt>Three-year loss</dt>
          <dd>
            Shares are down at least 20% at the latest close and on at least {minimumDownDays} of
            the last {observationDays} trading days. We compare each close with its own level three
            years earlier.
          </dd>
          <dt>Follow-up</dt>
          <dd>
            At least {observationDays} trading days have passed since the selloff ended. Shares
            remain at least 20% below the pre-selloff close.
          </dd>
          <dt>Recovery</dt>
          <dd>
            After {recoveryDays} consecutive closes at or above the pre-selloff price, we retire
            that event. A later drop needs fresh evidence.
          </dd>
        </dl>
      </section>
      <section>
        <h3>What does the evidence show?</h3>
        <p>
          <strong>Reported impact</strong> means the company linked AI to lost traffic, fewer
          billable hours, weaker demand or delays. <strong>Investor concern</strong> covers a
          specific risk to products, sales or margins that investors are weighing.
        </p>
        <p>
          Charts show the full price change. Earnings, interest rates and other news can also
          move a stock. We can’t isolate AI’s share of the loss.
        </p>
      </section>
      <section>
        <h3>Coverage and prices</h3>
        <p>
          We recheck selected US stocks and depositary receipts with every price update, regardless
          of chart range. The automated search flags leads for review. Each addition needs a
          company-specific source. We verify delistings against SEC filings and price history,
          then test the stock at its final exchange close. Later OTC trades are excluded.
        </p>
        <p>
          Daily USD closes from{' '}
          <a href="https://finance.yahoo.com/" target="_blank" rel="noreferrer">Yahoo Finance</a>,{' '}
          <a href="https://stockanalysis.com/" target="_blank" rel="noreferrer">Stock Analysis</a> and{' '}
          <a href="https://www.nasdaq.com/market-activity/stocks/screener" target="_blank" rel="noreferrer">
            Nasdaq
          </a>{' '}
          reflect splits and exclude dividends. Returns use the close on or before the start date.
          YTD starts at the prior year’s final close.
        </p>
        <div className="sources">
          <a
            href="https://github.com/cole-dexter/ai-casualty-index/blob/main/docs/coverage-review.md"
            target="_blank"
            rel="noreferrer"
          >
            Coverage review <ArrowUpRight size={15} />
          </a>
          <a href={import.meta.env.BASE_URL + 'review/'}>Live screening <ArrowUpRight size={15} /></a>
          <button
            disabled={!visible.length}
            onClick={() => exportCSV(visible, period)}
            aria-label="Export CSV"
            title="Export filtered current listings as CSV"
          >
            <Download size={15} /> Export CSV ({visible.length} current · {period})
          </button>
        </div>
      </section>
    </div>
  )
}

function exportCSV(stocks: Selection[], period: Period) {
  const rows = stocks.map((s) => [
    s.ticker,
    s.name,
    s.sector,
    ...s.points[0],
    ...s.points.at(-1)!,
    s.change.toFixed(4),
    s.assessment.threeYear!.toFixed(4),
    s.assessment.downDays,
    ...s.selloff,
    s.assessment.sinceStart.toFixed(4),
    s.assessment.sessions,
    evidenceLabel(s),
    s.source,
    s.url,
  ])
  const header = [
    'Ticker',
    'Company',
    'Sector',
    'Start',
    'Start close (USD)',
    'End',
    'End close (USD)',
    'Return (%)',
    '3Y return (%)',
    'Days with 3Y loss of at least 20% (last ' + observationDays + ')',
    'Selloff start',
    'Selloff end',
    'Return since selloff start (%)',
    'Trading days since selloff end',
    'AI evidence',
    'Source',
    'Link',
  ]
  const csv = [header, ...rows]
    .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
    .join('\r\n')
  const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = href
  a.download = 'ai-casualty-index-' + period + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

function OutsideIndex({ stock }: { stock: Stock }) {
  const { reason, recoveredOn, threeYear, sinceStart, downDays, sessions } = stock.assessment
  if (!reason) return null
  const reasons = {
    trend: 'The index requires a three-year loss of at least 20%.',
    history: 'There isn’t a full three years of price history yet.',
    recovery:
      recoveredOn &&
      'It completed a ' + recoveryDays + '-day recovery on ' + displayDate(recoveredOn) + '.',
    evidence: 'The available reporting gives only indirect evidence of AI disruption.',
    selloff: 'The reported selloff was smaller than 5%.',
    recent:
      'Only ' +
      sessions +
      ' of the required ' +
      observationDays +
      ' trading days have passed since the selloff.',
    baseline: 'The loss since the selloff began is less than 20%.',
    persistence:
      'Its three-year loss reached 20% on only ' +
      downDays +
      ' of the last ' +
      observationDays +
      ' trading days.',
  }
  return (
    <div className="excluded">
      <h2>{stock.name} is outside the index</h2>
      <p>{reasons[reason]}</p>
      <p>
        {threeYear !== null && '3Y return ' + percent(threeYear) + ' · '}
        Since {displayDate(stock.selloff[0])} {percent(sinceStart)}
      </p>
    </div>
  )
}

function App({ data, retired }: { data: History; retired: Snapshot['retired'] }) {
  const listedCount = universe.filter(company => !company.archive && !retired[company.ticker]).length
  const reviewed = useMemo(
    () =>
      universe.flatMap((company) => {
        const moved = !company.archive ? retired[company.ticker] : undefined
        const quotes = moved?.quotes ?? (company.archive ? archived : data)[company.ticker]
        const assessment = quotes && screen(quotes, company)
        const archive: Archive | undefined = company.archive ?? moved?.archive
        return assessment ? [{ ...company, archive, quotes, assessment }] : []
      }),
    [data, retired],
  )
  const stocks = useMemo(() => reviewed.filter((c) => !c.assessment.reason), [reviewed])
  const currentCount = stocks.filter((c) => !c.archive).length
  const sectors = Array.from(new Set(stocks.map((c) => c.sector))).sort()
  const [period, setPeriod] = useState<Period>(initialRange)
  const [list, setList] = useState(query.get('view') === 'list')
  const [sort, setSort] = useState<Sort | null>(null)
  const [sector, setSector] = useState(sectors.find((s) => s === query.get('sector')) || '')
  const [evidence, setEvidence] = useState(
    Object.keys(evidenceFilters).find((value) => value === query.get('evidence')) || '',
  )
  const [term, setTerm] = useState(query.get('q') || '')
  const filtered = Boolean(term || sector || evidence)
  const [selected, setSelected] = useState(location.hash.slice(1))
  const search = useRef<HTMLInputElement>(null)
  const main = useRef<HTMLElement>(null)
  const company = reviewed.find((c) => c.ticker === selected || c.archive?.laterTicker === selected)
  const searchTerm = term.trim().toLowerCase()
  const excluded = reviewed.find(
    (c) =>
      c.assessment.reason &&
      (c.name.toLowerCase() === searchTerm || c.ticker.toLowerCase() === searchTerm),
  )
  const { visible, former } = useMemo(() => {
    const results = stocks
      .filter(
        (c) =>
          (!sector || c.sector === sector) &&
          (!evidence || c.evidence === evidence) &&
          [c.name, c.ticker, c.archive?.laterTicker].join(' ').toLowerCase().includes(searchTerm),
      )
      .map((c) => ({ ...c, ...performance(c.quotes, period) }))
    if (sort)
      results.sort(
        (a, b) =>
          (sort.reverse ? -1 : 1) *
          (sort.field === 'name' ? a.name.localeCompare(b.name) : a[sort.field] - b[sort.field]),
      )
    return {
      visible: results.filter((c) => !c.archive),
      former: results.filter((c) => c.archive),
    }
  }, [searchTerm, sector, evidence, period, stocks, sort])
  const onlyFormer = !visible.length && former.length > 0 && filtered
  const archiveLink = former.length + (former.length === 1 ? ' former listing' : ' former listings')
  const dates = reviewed.filter((c) => !c.archive).map((c) => c.quotes.at(-1)![0]).sort()
  const asOf = dates[0]

  useEffect(() => {
    const params = new URLSearchParams()
    if (term) params.set('q', term)
    if (sector) params.set('sector', sector)
    if (evidence) params.set('evidence', evidence)
    if (period !== defaultRange) params.set('range', period)
    if (list) params.set('view', 'list')
    history.replaceState(
      history.state,
      '',
      location.pathname + (params.size ? '?' + params : '') + location.hash,
    )
  }, [term, sector, evidence, period, list])
  useEffect(() => {
    if (location.hash === '#former') document.getElementById('former')?.scrollIntoView()
    function sync() {
      setSelected(location.hash.slice(1))
    }
    function shortcut(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !document.activeElement?.matches('input, select, textarea') &&
        !document.querySelector('dialog')
      ) {
        e.preventDefault()
        search.current?.focus()
      }
    }
    addEventListener('hashchange', sync)
    addEventListener('keydown', shortcut)
    return () => {
      removeEventListener('hashchange', sync)
      removeEventListener('keydown', shortcut)
    }
  }, [])
  function open(id: string) {
    history.pushState({ overlay: true }, '', '#' + id)
    setSelected(id)
  }
  function searchFor(value: string) {
    if (location.hash === '#former') history.replaceState(null, '', location.pathname + location.search)
    setTerm(value)
    // Keep the first result in view when typing in the sticky search bar.
    if (main.current && main.current.getBoundingClientRect().top < 0) main.current.scrollIntoView()
  }
  function close() {
    if (history.state?.overlay) history.back()
    else {
      history.replaceState(null, '', location.pathname + location.search)
      setSelected('')
    }
  }
  return (
    <div className="page">
      <header>
        <h1>ai casualty index</h1>
        <nav aria-label="Links and tools">
          <a href="https://co-dex.io/" title="co-dex.io" aria-label="Portfolio at co-dex.io">
            <House size={18}>
              <g className="doorway">
                <path d="M9 12h6v9H9z" fill="currentColor" stroke="none" />
                <path className="door" d="M9 12h6v9H9z" fill="var(--bg)" />
              </g>
            </House>
          </a>
          <span aria-hidden="true">•</span>
          <RepositoryLink />
          <span aria-hidden="true">•</span>
          <button onClick={() => open('methodology')} aria-label="Methodology" title="Methodology">
            <BookOpen size={18}>
              <path
                className="turning-page"
                d="M12 5a5 5 0 0 1 4-2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4a5 5 0 0 0-4 2Z"
                fill="var(--bg)"
              />
            </BookOpen>
          </button>
          <span aria-hidden="true">•</span>
          <Theme />
        </nav>
      </header>
      <main ref={main}>
        <div className="search" role="search">
          <Search size={15} />
          <input
            type="search"
            ref={search}
            placeholder="search by name or ticker"
            aria-label="Search company or ticker"
            aria-controls={former.length ? 'companies former' : 'companies'}
            autoComplete="off"
            spellCheck={false}
            value={term}
            onChange={(e) => searchFor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              e.preventDefault()
              if (term) searchFor('')
              else e.currentTarget.blur()
            }}
          />
          {term ? (
            <button
              onClick={() => {
                searchFor('')
                search.current?.focus()
              }}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          ) : (
            <kbd aria-hidden="true">/</kbd>
          )}
        </div>
        <div className="intro">
          <p>Tracking lasting share price declines tied to AI risks.</p>
          <div className="meta">
            <span aria-live="polite">
              {onlyFormer ? (
                archiveLink
              ) : (
                <>
                  {filtered ? visible.length + ' of ' : ''}
                  {currentCount} <span className={filtered ? 'total' : undefined}>companies</span>
                </>
              )}
            </span>
            {asOf && !onlyFormer && (
              <span>
                {asOf === dates.at(-1) ? (
                  <span className="updated">updated </span>
                ) : (
                  'all current through '
                )}
                <time dateTime={asOf}>{displayDate(asOf)}</time>
              </span>
            )}
            {!!former.length && !onlyFormer && (
              <a href="#former" aria-label={'Jump to ' + archiveLink}>
                archive ({former.length}) <ArrowDown size={13} />
              </a>
            )}
          </div>
        </div>
        <div className="toolbar">
          <Ranges period={period} select={setPeriod} />
          <div className="filters">
            <Filter
              label="Filter by sector"
              value={sector}
              options={{ '': 'All sectors', ...Object.fromEntries(sectors.map((s) => [s, s])) }}
              onChange={setSector}
            />
            <Filter
              label="Filter by AI evidence"
              value={evidence}
              options={evidenceFilters}
              onChange={setEvidence}
            />
          </div>
          <div className="layout" role="group" aria-label="View">
            <button
              aria-label="Grid view"
              title="Grid view"
              aria-pressed={!list}
              onClick={() => {
                setList(false)
                setSort(null)
              }}
            >
              <LayoutGrid size={17} />
            </button>
            <button
              aria-label="List view"
              title="List view"
              aria-pressed={list}
              onClick={() => setList(true)}
            >
              <List size={19} />
            </button>
          </div>
        </div>
        <div id="companies" className={list ? 'rows' : 'cards'} aria-label="Companies">
          {list && visible.length > 0 && <SortHeader sort={sort} setSort={setSort} period={period} />}
          {visible.map((s) => (
            <Card key={s.ticker} stock={s} list={list} open={() => open(s.ticker)} />
          ))}
        </div>
        {!visible.length && !onlyFormer && (
          <div className="empty" role="status">
            {excluded ? (
              <OutsideIndex stock={excluded} />
            ) : (
              <p>{currentCount ? 'No matching companies.' : 'No companies currently qualify.'}</p>
            )}
            {excluded && <button onClick={() => open('methodology')}>See methodology</button>}
            {filtered && (
              <button
                onClick={() => {
                  setTerm('')
                  setSector('')
                  setEvidence('')
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
        {former.length > 0 && (
          <aside id="former" className="former" aria-label="Former listings">
            <h2>former listings</h2>
            {former.map((s) => (
              <div className={list ? 'rows' : 'cards'} key={s.ticker}>
                <Card stock={s} list={list} open={() => open(s.ticker)} />
                <ListingHistory archive={s.archive!} />
              </div>
            ))}
          </aside>
        )}
      </main>
      <footer>
        <span>
          daily closes in USD
          <span aria-hidden="true"> · </span>
          <button onClick={() => open('methodology')}>data sources</button>
        </span>
        <button onClick={() => window.scrollTo(0, 0)}>
          back to top <ArrowUp size={14} />
        </button>
      </footer>
      {selected === 'methodology' && (
        <Modal close={close} label="Methodology" heading={<h2>methodology</h2>}>
          <Methodology
            count={currentCount}
            listedCount={listedCount}
            former={stocks.length - currentCount}
            visible={visible}
            period={period}
          />
        </Modal>
      )}
      {company && (
        <Modal key={company.ticker} close={close} label={company.name + ' details'}>
          {company.assessment.reason ? (
            <OutsideIndex stock={company} />
          ) : (
            <CompanyDetails company={company} initial={period} />
          )}
        </Modal>
      )}
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)
fetch(import.meta.env.BASE_URL + 'prices.json', {
  headers: { Accept: 'application/vnd.ai-casualty-index+json' },
})
  .then((r) => r.json())
  .then((data) => {
    root.render(<App data={data.prices ?? data} retired={data.retired ?? {}} />)
  })
  .catch(() =>
    root.render(
      <div className="empty">
        Unable to load prices. <button onClick={() => location.reload()}>Retry</button>
      </div>,
    ),
  )
