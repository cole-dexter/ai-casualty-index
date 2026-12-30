import { useId, useState } from 'react'
import { displayDate, money, type Quote } from './market'

type Mode = 'card' | 'full' | 'line'
type ChartProps = { points: Quote[]; mode?: Mode; name: string; highlight?: string[] }

function axisLabels(points: Quote[]) {
  const years = points.length > 280
  const short = points.length < 40
  return Array.from({ length: years ? 4 : 5 }, (_, i) => {
    const date = points[Math.round((i / (years ? 3 : 4)) * (points.length - 1))][0]
    const label = new Date(date).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: short ? 'numeric' : undefined,
      year: years ? '2-digit' : undefined,
    })
    return years ? label.replace(' ', " '") : label
  })
}

// Keep the peaks and troughs when several sessions map to a single pixel.
function vertices(points: Quote[], pixels: number) {
  if (points.length <= pixels * 2) return points.map((_, i) => i)
  const indices = [0]
  const step = (points.length - 2) / pixels
  for (let n = 0; n < pixels; n++) {
    let min = 1 + Math.floor(n * step),
      max = min
    for (let i = min + 1; i <= Math.floor((n + 1) * step); i++) {
      if (points[i][1] < points[min][1]) min = i
      if (points[i][1] > points[max][1]) max = i
    }
    indices.push(Math.min(min, max), Math.max(min, max))
  }
  indices.push(points.length - 1)
  return indices
}

export function Chart({ points, mode = 'card', name, highlight }: ChartProps) {
  const id = useId()
  const [hover, setHover] = useState<number | null>(null)
  const full = mode === 'full',
    mini = mode === 'line'
  const last = points.length - 1
  const heights = points.map((q) => q[1])
  const high = Math.max(...heights),
    low = Math.min(...heights)
  const x = (i: number) => (i / (last || 1)) * 100
  const y = (price: number) => (high === low ? 50 : 6 + ((high - price) * 88) / (high - low))
  const path = vertices(points, full ? 800 : mini ? 100 : 300)
    .map((i) => x(i).toFixed(2) + ',' + y(heights[i]).toFixed(2))
    .join(' ')
  const eventStart = highlight ? points.findIndex((q) => q[0] === highlight[0]) : -1
  const eventEnd = highlight ? points.findIndex((q) => q[0] === highlight[1]) : -1
  const active = hover === null ? last : Math.min(hover, last)
  const left = x(active) + '%',
    top = y(heights[active]) + '%'
  const ticks = full ? [6, 28, 50, 72, 94] : [10, 50, 90]
  return (
    <div className={'chart ' + mode}>
      <div
        className="plot"
        aria-label={name + ' closing share prices in US dollars'}
        role={full ? 'slider' : 'img'}
        tabIndex={full ? 0 : undefined}
        aria-valuemin={full ? 0 : undefined}
        aria-valuemax={full ? last : undefined}
        aria-valuenow={full ? active : undefined}
        aria-valuetext={full ? displayDate(points[active][0]) + ' ' + money(heights[active]) : undefined}
        onKeyDown={(e) => {
          if (!full || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          setHover(
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? last
                : Math.max(0, Math.min(last, active + (e.key === 'ArrowLeft' ? -1 : 1))),
          )
        }}
        onBlur={() => setHover(null)}
        onPointerMove={(e) => {
          if (mini || (e.pointerType === 'touch' && !full)) return
          const rect = e.currentTarget.getBoundingClientRect()
          setHover(Math.round(last * Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))))
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'touch') setHover(null)
        }}
        onPointerDown={(e) => {
          if (!full) return
          const rect = e.currentTarget.getBoundingClientRect()
          setHover(Math.max(0, Math.round((last * (e.clientX - rect.left)) / rect.width)))
        }}
      >
        {!mini &&
          ticks.map((t) => (
            <span key={t} className="gridline" style={{ top: t + '%' }}>
              {full && <span>{money(high - ((t - 6) / 88) * (high - low))}</span>}
            </span>
          ))}
        {eventStart >= 0 && eventEnd >= 0 && (
          <span
            className="highlight"
            style={{
              left: x(eventStart) + '%',
              width: x(eventEnd) - x(eventStart) + '%',
            }}
          />
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".075" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".005" />
            </linearGradient>
          </defs>
          <polygon points={'0,100 ' + path + ' 100,100'} fill={'url(#' + id + ')'} />
          <polyline
            points={path}
            fill="none"
            stroke="currentColor"
            strokeWidth={full ? 1.65 : 1.25}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        {!mini && <span className="point" style={{ left, top }} />}
        {hover !== null && (
          <>
            <span className="guide" style={{ left }} />
            <span
              className="tooltip"
              style={{
                left: `clamp(66px, ${left}, 100% - 66px)`,
                top: y(heights[active]) < 45 ? '58%' : '0%',
              }}
            >
              {displayDate(points[active][0])}
              <strong>{money(heights[active])}</strong>
            </span>
          </>
        )}
      </div>
      {!mini && (
        <div className="axis">
          {axisLabels(points).map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>
      )}
    </div>
  )
}
