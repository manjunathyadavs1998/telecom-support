import type { ReactNode } from 'react'
import { CartesianGrid, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate } from '@/lib/format'
import type { CaseTrend } from '@/types/api'
import { ChartPanel } from './ChartPanel'
import type { DrillTarget } from './drillDown'
import { DrillLink } from './DrillLink'

type DayMetric = 'CREATED' | 'RESOLVED' | 'CLOSED'

type TrendChartsProps = {
  trend: CaseTrend | undefined
  /** Loading / empty / error content for both panels. */
  state?: ReactNode
  drill: (date: string, metric: DayMetric, count: number) => DrillTarget | null
}

/** Categorical slots in fixed order (§4 chart tokens): Created, Resolved, Closed. */
const SERIES = [
  { key: 'created', label: 'Created', color: 'var(--chart-1)', metric: 'CREATED' },
  { key: 'resolved', label: 'Resolved', color: 'var(--chart-2)', metric: 'RESOLVED' },
  { key: 'closed', label: 'Closed', color: 'var(--chart-3)', metric: 'CLOSED' },
] as const

const AXIS = { stroke: 'var(--chart-axis)', fontSize: 12, tick: { fill: 'var(--muted-foreground)' } }

/** `25 Nov` from `YYYY-MM-DD` (calendar date, no zone shift). */
function shortDate(ymd: string): string {
  return formatDate(ymd).replace(/ \d{4}$/, '')
}

type Row = Record<string, string | number | boolean | null>

/**
 * Two series per measure: a solid line over complete days and a dashed line from the last complete day to today (in progress,
 * hollow marker), so a partial day never looks final (§3.1 Trend).
 */
function rows(trend: CaseTrend): Row[] {
  const buckets = trend.buckets
  const partialAt = buckets.findIndex((b) => b.partial)
  return buckets.map((b, i) => {
    const row: Row = { date: b.date, label: shortDate(b.date), partial: b.partial }
    for (const key of ['created', 'resolved', 'closed', 'openAtEnd'] as const) {
      const value = Number(b[key])
      row[key] = partialAt >= 0 && i >= partialAt ? null : value
      row[`${key}Partial`] = partialAt >= 0 && i >= partialAt - 1 ? value : null
    }
    return row
  })
}

function summaryText(trend: CaseTrend): string {
  const sum = (key: 'created' | 'resolved' | 'closed') => trend.buckets.reduce((n, b) => n + Number(b[key]), 0)
  const days = trend.buckets.length
  const top = trend.buckets.reduce((best, b) => (Number(b.created) > Number(best?.created ?? -1) ? b : best), trend.buckets[0])
  const most = top && Number(top.created) > 0 ? `; most created on ${shortDate(top.date)}: ${top.created}` : ''
  return `${sum('created')} created, ${sum('resolved')} resolved and ${sum('closed')} closed over ${days} ${days === 1 ? 'day' : 'days'}${most}.`
}

function backlogText(trend: CaseTrend): string {
  const last = trend.buckets.at(-1)
  const first = trend.buckets[0]
  if (!last || !first) return 'No days in this period.'
  return `Open cases at the end of each day: ${first.openAtEnd} on ${shortDate(first.date)}, ${last.openAtEnd} on ${shortDate(last.date)}${last.partial ? ' (in progress)' : ''}.`
}

const TOOLTIP_LABEL: Record<string, string> = { created: 'Created', resolved: 'Resolved', closed: 'Closed', openAtEnd: 'Open at end of day' }

/** One line per measure from the day's own values (the partial-day helper series would list it twice). */
function DayTooltip({ keys, active, payload }: { keys: readonly string[]; active?: boolean; payload?: readonly { payload?: Row }[] }) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  const bucket = (k: string) => (row[k] ?? row[`${k}Partial`]) as number | null
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-soft-md">
      <p className="font-medium">
        {formatDate(String(row.date))}
        {row.partial ? ' (in progress)' : ''}
      </p>
      {keys.map((k) => (
        <p key={k} className="tabular-nums">
          {TOOLTIP_LABEL[k]}: {bucket(k) ?? 0}
        </p>
      ))}
    </div>
  )
}

/** A label on the last point only (selective direct labels, dataviz). */
function endLabel(name: string, lastIndex: number) {
  function EndLabel(props: { x?: number | string; y?: number | string; index?: number }) {
    if (props.index !== lastIndex || props.x == null || props.y == null) return null
    return (
      <text x={Number(props.x) + 6} y={Number(props.y)} dy={4} fontSize={12} fill="var(--muted-foreground)">
        {name}
      </text>
    )
  }
  return EndLabel
}

/**
 * The A2 trend (05-business/frontend.md §3.1 Trend; BUS-01.2): (a) "Opened vs closed per day" — created, resolved, closed —
 * and (b) "Open cases at end of day", two charts and never a dual axis (OQ 1). Each has a table with day drill-down links.
 */
export function TrendCharts({ trend, state, drill }: TrendChartsProps) {
  const data = trend ? rows(trend) : []
  const last = data.length - 1
  const hasPartial = !!trend?.buckets.some((b) => b.partial)

  const table = trend ? (
    <div className="overflow-x-auto">
      <Table>
        <TableCaption className="sr-only">Cases per day (IST)</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Date</TableHead>
            <TableHead scope="col" className="text-right">Created</TableHead>
            <TableHead scope="col" className="text-right">Resolved</TableHead>
            <TableHead scope="col" className="text-right">Closed</TableHead>
            <TableHead scope="col" className="text-right">Open at end of day</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {trend.buckets.map((b) => (
            <TableRow key={b.date}>
              <TableHead scope="row" className="font-normal">
                {formatDate(b.date)}
                {b.partial ? ' (in progress)' : ''}
              </TableHead>
              {SERIES.map((s) => (
                <TableCell key={s.key} className="text-right">
                  <DrillLink
                    count={Number(b[s.key])}
                    target={drill(b.date, s.metric, Number(b[s.key]))}
                    label={`${s.label} on ${formatDate(b.date)}`}
                  />
                </TableCell>
              ))}
              <TableCell className="text-right tabular-nums">{b.openAtEnd}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  ) : null

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ChartPanel
        title="Opened vs closed per day"
        summary={trend ? summaryText(trend) : ''}
        state={state}
        table={table}
        chart={
          <ResponsiveContainer width="100%" height="100%">
            <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 72, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="label" {...AXIS} tickLine={false} />
              <YAxis allowDecimals={false} width={40} {...AXIS} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ stroke: 'var(--chart-axis)' }} content={<DayTooltip keys={['created', 'resolved', 'closed']} />} />
              <Legend verticalAlign="top" height={28} iconType="plainline" />
              {SERIES.map((s) => (
                <Line
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={{ r: 3, fill: s.color, stroke: 'var(--surface)', strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                  connectNulls={false}
                >
                  {!hasPartial ? <LabelList content={endLabel(s.label, last)} /> : null}
                </Line>
              ))}
              {hasPartial
                ? SERIES.map((s) => (
                    <Line
                      key={`${s.key}Partial`}
                      dataKey={`${s.key}Partial`}
                      name={`${s.label} (in progress)`}
                      legendType="none"
                      stroke={s.color}
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={(props: { cx?: number; cy?: number; index?: number }) =>
                        props.index === last && props.cx != null && props.cy != null ? (
                          <circle key={`${s.key}-p`} cx={props.cx} cy={props.cy} r={4} fill="var(--surface)" stroke={s.color} strokeWidth={2} />
                        ) : (
                          <g key={`${s.key}-p-${props.index}`} />
                        )
                      }
                      isAnimationActive={false}
                    >
                      <LabelList content={endLabel(s.label, last)} />
                    </Line>
                  ))
                : null}
            </LineChart>
          </ResponsiveContainer>
        }
      />
      <ChartPanel
        title="Open cases at end of day"
        summary={trend ? backlogText(trend) : ''}
        state={state}
        table={table}
        chart={
          <ResponsiveContainer width="100%" height="100%">
            <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="label" {...AXIS} tickLine={false} />
              <YAxis allowDecimals={false} width={40} {...AXIS} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ stroke: 'var(--chart-axis)' }} content={<DayTooltip keys={['openAtEnd']} />} />
              <Line dataKey="openAtEnd" name="Open at end of day" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3, fill: 'var(--chart-1)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
              {hasPartial ? (
                <Line
                  dataKey="openAtEndPartial"
                  name="Open at end of day (in progress)"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={(props: { cx?: number; cy?: number; index?: number }) =>
                    props.index === last && props.cx != null && props.cy != null ? (
                      <circle key="open-p" cx={props.cx} cy={props.cy} r={4} fill="var(--surface)" stroke="var(--chart-1)" strokeWidth={2} />
                    ) : (
                      <g key={`open-p-${props.index}`} />
                    )
                  }
                  isAnimationActive={false}
                />
              ) : null}
            </LineChart>
          </ResponsiveContainer>
        }
      />
    </div>
  )
}
