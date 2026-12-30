import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ChevronDown,
  Download,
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
import Robot from './Robot'
import { Chart } from './Chart'
import '@fontsource-variable/jetbrains-mono'
import './style.css'

type Stock = (typeof universe)[number] & {
  quotes: Quote[]
  assessment: NonNullable<ReturnType<typeof screen>>
}
type Selection = Stock & ReturnType<typeof performance>
const evidenceLabel = (stock: Stock) =>
  stock.evidence === 'demand' ? 'Company reported weaker demand' : 'Investor concern'
const query = new URLSearchParams(location.search)
const sortFields = { name: 'Company', price: 'Price', change: 'Change' }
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
  return (
    <button
      className="theme"
      aria-label={label}
      title={label}
      onClick={() => {
        const theme = dark ? 'light' : 'dark'
        document.documentElement.dataset.theme = theme
        try {
          localStorage.setItem('codex-theme', theme)
        } catch {}
        setDark(!dark)
      }}
    >
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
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
      <div>
        <h2>{stock.name}</h2>
        <div className="ticker">{stock.ticker}</div>
      </div>
    </div>
  )
}

function Price({ stock }: { stock: Selection }) {
  return (
    <div className="price">
      <strong>{money(stock.price)}</strong>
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

function Modal({ close, children, label }: { close: () => void; children: ReactNode; label: string }) {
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
        <button className="close" aria-label="Close" onClick={close} autoFocus>
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  )
}

function CompanyDetails({ company, initial }: { company: Stock; initial: Period }) {
  const [period, select] = useState(initial)
  const [eventView, setEventView] = useState(false)
  const { quotes, ticker, note, source, date, url, selloff, assessment } = company
  const [from, to] = selloff
  const { start, end, sinceStart, threeYear, downDays } = assessment
  const move = 100 * (quotes[end][1] / quotes[start][1] - 1)
  const stock = { ...company, ...performance(quotes, period) }
  const points = eventView ? quotes.slice(start) : stock.points
  const view = eventView ? { ...stock, change: sinceStart } : stock
  return (
    <div className={view.change < 0 ? 'down' : 'up'}>
      <Identity stock={stock} />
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
          Shares closed at {money(quotes[start][1])} on {displayDate(from)}. The three-year return is{' '}
          {percent(threeYear!)} and was −20% or worse on {downDays} of the last {observationDays} trading
          days.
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
          <a
            href={'https://finance.yahoo.com/quote/' + ticker + '/history/'}
            target="_blank"
            rel="noreferrer"
          >
            Price history <ArrowUpRight size={15} />
          </a>
        </div>
      </section>
    </div>
  )
}

function Methodology({ count }: { count: number }) {
  return (
    <div className="method">
      <h2>methodology</h2>
      <section>
        <h3>
          {count} of {universe.length} companies qualify
        </h3>
        <p>
          We look for a selloff of at least 5% in a US-listed stock. A disclosure or published report
          must connect it to an AI risk to the company’s products or revenue. A sector-wide dip alone
          doesn’t qualify.
        </p>
        <h3>What counts as evidence?</h3>
        <p>
          “Reported impact” means the company linked weaker demand or delays to AI. “Investor concern”
          covers risks investors or analysts identified.
        </p>
        <h3>Has the decline lasted?</h3>
        <p>
          The stock must be down at least 20% over three years, both today and on at least{' '}
          {minimumDownDays} of the last {observationDays} trading days. We compare each close with its
          level three years earlier. Shorter histories don’t count.
        </p>
        <h3>What if the stock recovers?</h3>
        <p>
          We wait {observationDays} trading days after the selloff ends. The latest price must still be
          at least 20% below the starting close. After {recoveryDays} consecutive closes at or above that
          price, a later decline needs new evidence.
        </p>
        <h3>How much of the loss came from AI?</h3>
        <p>
          Prices alone can’t separate AI’s impact from earnings, rates or other news. We chose these
          thresholds to screen for lasting losses. We recheck them after every price update, regardless
          of the chart range.
        </p>
        <h3>Data and coverage</h3>
        <p>
          Daily US dollar closing prices come from{' '}
          <a href="https://finance.yahoo.com/" target="_blank" rel="noreferrer">
            Yahoo Finance <ArrowUpRight size={15} />
          </a>
          ,{' '}
          <a href="https://stockanalysis.com/" target="_blank" rel="noreferrer">
            Stock Analysis <ArrowUpRight size={15} />
          </a>{' '}
          and{' '}
          <a
            href="https://www.nasdaq.com/market-activity/stocks/screener"
            target="_blank"
            rel="noreferrer"
          >
            Nasdaq <ArrowUpRight size={15} />
          </a>
          . We adjust for splits and exclude dividends. Returns use the close on or before the start
          date. YTD starts at the prior year’s last close. Coverage is curated and incomplete.
        </p>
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

function App({ data }: { data: History }) {
  const reviewed = useMemo(
    () =>
      universe.flatMap((company) => {
        const quotes = data[company.ticker]
        const assessment = quotes && screen(quotes, company)
        return assessment ? [{ ...company, quotes, assessment }] : []
      }),
    [data],
  )
  const stocks = useMemo(() => reviewed.filter((c) => !c.assessment.reason), [reviewed])
  const sectors = Array.from(new Set(stocks.map((c) => c.sector))).sort()
  const [period, setPeriod] = useState<Period>(initialRange)
  const [list, setList] = useState(query.get('view') === 'list')
  const [sort, setSort] = useState<Sort | null>(null)
  const [sector, setSector] = useState(sectors.find((s) => s === query.get('sector')) || '')
  const [evidence, setEvidence] = useState(
    ['demand', 'specific'].find((value) => value === query.get('evidence')) || '',
  )
  const [term, setTerm] = useState(query.get('q') || '')
  const filtered = Boolean(term || sector || evidence)
  const [selected, setSelected] = useState(location.hash.slice(1))
  const search = useRef<HTMLInputElement>(null)
  const company = reviewed.find((c) => c.ticker === selected)
  const searchTerm = term.trim().toLowerCase()
  const excluded = reviewed.find(
    (c) =>
      c.assessment.reason &&
      (c.name.toLowerCase() === searchTerm || c.ticker.toLowerCase() === searchTerm),
  )
  const visible = useMemo(() => {
    const results = stocks
      .filter(
        (c) =>
          (!sector || c.sector === sector) &&
          (!evidence || c.evidence === evidence) &&
          (c.name + ' ' + c.ticker).toLowerCase().includes(searchTerm),
      )
      .map((c) => ({ ...c, ...performance(c.quotes, period) }))
    if (sort)
      results.sort(
        (a, b) =>
          (sort.reverse ? -1 : 1) *
          (sort.field === 'name' ? a.name.localeCompare(b.name) : a[sort.field] - b[sort.field]),
      )
    return results
  }, [searchTerm, sector, evidence, period, stocks, sort])
  const dates = reviewed.map((c) => c.quotes.at(-1)![0]).sort()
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
    function sync() {
      setSelected(location.hash.slice(1))
    }
    function shortcut(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        document.activeElement !== search.current &&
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
        <a className="brand" href="https://co-dex.io" target="_blank" rel="noreferrer">
          <img src={import.meta.env.BASE_URL + 'favicon.svg'} width="22" height="22" alt="" />
          co-dex.io <ArrowUpRight size={15} />
        </a>
        <nav>
          <button onClick={() => open('methodology')}>methodology</button>
          <b>·</b>
          <button
            className="export"
            disabled={!visible.length}
            onClick={() => exportCSV(visible, period)}
            aria-label="Export CSV"
            title="Export filtered results as CSV"
          >
            <Download size={15} />
            <span>export csv</span>
          </button>
          <b>·</b>
          <Theme />
        </nav>
      </header>
      <main>
        <div className="hero">
          <div>
            <h1>ai casualty index</h1>
            <p>Tracking lasting share price declines tied to AI risks.</p>
            <div className="meta">
              <span aria-live="polite">
                {filtered ? visible.length + ' of ' : ''}
                {stocks.length} companies
              </span>
              {asOf && (
                <>
                  <b>·</b>
                  {asOf === dates.at(-1) ? 'updated' : 'all current through'} {displayDate(asOf)}
                </>
              )}
            </div>
          </div>
          <Robot />
        </div>
        <div className="toolbar">
          <div className="search">
            <Search size={17} />
            <input
              type="search"
              ref={search}
              placeholder="Search company or ticker"
              aria-label="Search company or ticker"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            {term ? (
              <button
                onClick={() => {
                  setTerm('')
                  search.current?.focus()
                }}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <div className="filters">
            <div className={'sector' + (sector ? ' active' : '')}>
              <select
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                aria-label="Filter by sector"
              >
                <option value="">All sectors</option>
                {sectors.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <ChevronDown size={15} />
            </div>
            <div className="sector evidence">
              <select
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                aria-label="Filter by AI evidence"
              >
                <option value="">All evidence</option>
                <option value="demand">Reported impact</option>
                <option value="specific">Investor concern</option>
              </select>
              <ChevronDown size={15} />
            </div>
          </div>
          <Ranges period={period} select={setPeriod} />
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
        <div className={list ? 'rows' : 'cards'} aria-label="Companies">
          {list && visible.length > 0 && <SortHeader sort={sort} setSort={setSort} period={period} />}
          {visible.map((s) => (
            <Card key={s.ticker} stock={s} list={list} open={() => open(s.ticker)} />
          ))}
        </div>
        {!visible.length && (
          <div className="empty" role="status">
            {excluded ? (
              <OutsideIndex stock={excluded} />
            ) : (
              <p>{stocks.length ? 'No matching companies.' : 'No companies currently qualify.'}</p>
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
      </main>
      <footer>
        <span>
          Daily closes in USD · <button onClick={() => open('methodology')}>Data sources</button>
        </span>
        <button onClick={() => window.scrollTo(0, 0)}>
          back to top <ArrowUp size={14} />
        </button>
      </footer>
      {selected === 'methodology' && (
        <Modal close={close} label="Methodology">
          <Methodology count={stocks.length} />
        </Modal>
      )}
      {company && (
        <Modal close={close} label={company.name + ' details'}>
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
fetch(import.meta.env.BASE_URL + 'prices.json')
  .then((r) => r.json())
  .then((data) => {
    root.render(<App data={data} />)
  })
  .catch(() =>
    root.render(
      <div className="empty">
        Unable to load prices. <button onClick={() => location.reload()}>Retry</button>
      </div>,
    ),
  )
