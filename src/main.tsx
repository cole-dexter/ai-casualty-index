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
  drawdown,
  displayDate,
  money,
  percent,
  periods,
  performance,
  type Period,
  type History,
  type Quote,
} from './market'
import universe from './companies.json'
import Robot from './Robot'
import { Chart } from './Chart'
import '@fontsource-variable/jetbrains-mono'
import './style.css'

type Stock = (typeof universe)[number] & { quotes: Quote[] }
type Selection = Stock & ReturnType<typeof performance>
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

const initialRange = periods.find((p) => p === query.get('range')) || '1Y'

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
      <img className="mark" src={import.meta.env.BASE_URL + 'logos/' + stock.ticker + '.svg'} alt="" width="34" height="34" />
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
  const { quotes, ticker, note, source, date, url, selloff } = company
  const [from, to] = selloff
  const start = quotes.findIndex((q) => q[0] === from)
  const end = quotes.findIndex((q) => q[0] === to)
  const move = 100 * (quotes[end][1] / quotes[start][1] - 1)
  const stock = { ...company, ...performance(quotes, period) }
  const points = eventView ? quotes.slice(Math.max(0, start - 12), end + 13) : stock.points
  const view = eventView ? { ...stock, price: quotes[end][1], change: move } : stock
  const { high, low, change } = drawdown(quotes.filter((q) => q[0] >= '2022-11-30'))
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
        {eventView
          ? 'Shaded selloff · Close on ' + displayDate(to) + ' · USD'
          : (stock.partial ? 'Since listing · ' : '') +
            displayDate(points[0][0]) +
            ' – ' +
            displayDate(points.at(-1)![0]) +
            ' · USD'}
      </div>
      <section>
        <div className="event-heading">
          <h3>
            AI-related selloff <span className="loss">{percent(move)}</span>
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
        <p className="dates">
          {displayDate(from)} – {displayDate(to)}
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
      <section>
        <h3>
          Largest drop since Nov 2022 <span className="loss">{percent(change)}</span>
        </h3>
        <p>
          From {money(high[1])} on {displayDate(high[0])} to {money(low[1])} on {displayDate(low[0])}.
          Other factors can contribute to this decline.
        </p>
      </section>
    </div>
  )
}

function Methodology() {
  return (
    <div className="method">
      <h2>methodology</h2>
      <section>
        <h3>Which companies qualify?</h3>
        <p>
          This curated index covers US-listed shares and depositary receipts that fell at least 20% from
          a closing high to a later closing low since ChatGPT launched on November 30, 2022. Each also
          lost at least 5% during a selloff linked by published reporting to AI competition, automation
          or a change in customer demand.
        </p>
        <h3>How much of the drop came from AI?</h3>
        <p>
          The selloff dates follow the reporting, from a single trading session to several months for
          longer trends. We measure the full price change between those closes. AI concerns may explain
          only part of a decline. Earnings, rates and company-specific events also affect prices. Open a
          company to read the evidence and check the source.
        </p>
        <h3>How are returns calculated?</h3>
        <p>
          Each percentage compares the latest close with the close on or before the start of your range.
          YTD starts at the last close of the prior year. For newer listings the chart starts at the
          first available close. Companies remain in the index after a recovery.
        </p>
        <h3>Data and coverage</h3>
        <p>
          Daily US dollar closing prices come from{' '}
          <a href="https://finance.yahoo.com/" target="_blank" rel="noreferrer">
            Yahoo Finance <ArrowUpRight size={15} />
          </a>,{' '}
          <a href="https://stockanalysis.com/" target="_blank" rel="noreferrer">
            Stock Analysis <ArrowUpRight size={15} />
          </a>{' '}
          and{' '}
          <a href="https://www.nasdaq.com/market-activity/stocks/screener" target="_blank" rel="noreferrer">
            Nasdaq <ArrowUpRight size={15} />
          </a>
          . Prices reflect stock splits and exclude dividends. Each chart uses its own price scale. Coverage is
          reviewed by hand and may miss some companies.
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
    ...s.selloff,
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
    'Selloff start',
    'Selloff end',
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

function App({ data }: { data: History }) {
  const stocks = useMemo(
    () => universe.filter((c) => data[c.ticker]?.length).map((c) => ({ ...c, quotes: data[c.ticker] })),
    [data],
  )
  const sectors = Array.from(new Set(stocks.map((c) => c.sector))).sort()
  const [period, setPeriod] = useState<Period>(initialRange)
  const [list, setList] = useState(query.get('view') === 'list')
  const [sort, setSort] = useState<Sort | null>(null)
  const [sector, setSector] = useState(sectors.find((s) => s === query.get('sector')) || '')
  const [term, setTerm] = useState(query.get('q') || '')
  const [selected, setSelected] = useState(location.hash.slice(1))
  const search = useRef<HTMLInputElement>(null)
  const company = stocks.find((c) => c.ticker === selected)
  const visible = useMemo(() => {
    const results = stocks
      .filter(
        (c) =>
          (!sector || c.sector === sector) &&
          (c.name + ' ' + c.ticker).toLowerCase().includes(term.trim().toLowerCase()),
      )
      .map((c) => ({ ...c, ...performance(c.quotes, period) }))
    if (sort)
      results.sort(
        (a, b) =>
          (sort.reverse ? -1 : 1) *
          (sort.field === 'name' ? a.name.localeCompare(b.name) : a[sort.field] - b[sort.field]),
      )
    return results
  }, [term, sector, period, stocks, sort])
  const dates = stocks.map((c) => c.quotes.at(-1)![0]).sort()
  const asOf = dates[0]

  useEffect(() => {
    const params = new URLSearchParams()
    if (term) params.set('q', term)
    if (sector) params.set('sector', sector)
    if (period !== '1Y') params.set('range', period)
    if (list) params.set('view', 'list')
    history.replaceState(
      history.state,
      '',
      location.pathname + (params.size ? '?' + params : '') + location.hash,
    )
  }, [term, sector, period, list])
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
            <p>Tracking public companies hit hardest by AI disruption.</p>
            <div className="meta">
              <span aria-live="polite">
                {term || sector ? visible.length + ' of ' : ''}
                {stocks.length} companies
              </span>
              <b>·</b>
              {asOf === dates.at(-1) ? 'updated' : 'all current through'} {displayDate(asOf)}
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
          <div className="empty">
            <p>No matching companies.</p>
            <button
              onClick={() => {
                setTerm('')
                setSector('')
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </main>
      <footer>
        <span>
          Daily closes in USD ·{' '}
          <button onClick={() => open('methodology')}>Data sources</button>
        </span>
        <button onClick={() => window.scrollTo(0, 0)}>
          back to top <ArrowUp size={14} />
        </button>
      </footer>
      {selected === 'methodology' && (
        <Modal close={close} label="Methodology">
          <Methodology />
        </Modal>
      )}
      {company && (
        <Modal close={close} label={company.name + ' details'}>
          <CompanyDetails company={company} initial={period} />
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
