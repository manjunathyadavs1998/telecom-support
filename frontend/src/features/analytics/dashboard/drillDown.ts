import { daysBetween } from '@/lib/dateWindow'
import type { CaseMetric, CaseStatus, ReportFilters, Severity } from '@/types/api'
import { OPEN_STATUSES, toSearch, type ReportParams } from '../shared/useReportParams'

/**
 * Drill-down targets (05-business/frontend.md §3.2; BUS-02.2, backend R5, OQ 13). Pure: the only place with the §3.2 table.
 * Links carry the **echoed** effective filters so the target total equals the source count. A count of 0 is never a link.
 */

export type DrillSource =
  /** An A1 tile. */
  | { kind: 'tile'; metric: CaseMetric; count: number }
  /** A distribution table cell: leaf (or top level) × severity (or all), created or open now. */
  | { kind: 'cell'; category: string; severity?: Severity; open: boolean; inactive: boolean; count: number }
  /** A trend table day cell. */
  | { kind: 'day'; date: string; metric: 'CREATED' | 'RESOLVED' | 'CLOSED'; count: number }

export type DrillContext = {
  /** `audit.read`: drill into `/audit`. */
  canAudit: boolean
  /** `case.read.queue`: drill into the 04 queue `/outbound`. */
  canQueue: boolean
  /** Today in IST (`todayIst()`). */
  today: string
}

/** A link target: path + search, plus the screen-reader suffix of the link. */
export type DrillTarget = { to: string; hint?: string }

/** The queue's created window is at most 366 days (04 O2), so a backlog link covers the last 12 months (OQ 2). */
export const QUEUE_BACKLOG_HINT = 'Opens your queue: cases created in the last 12 months'

function minusDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

function auditTarget(source: DrillSource, f: ReportFilters): DrillTarget {
  const params: ReportParams = {
    period: 'CUSTOM',
    from: f.from,
    to: f.to,
    category: f.categoryCode ?? undefined,
    severity: (f.severity ?? []) as Severity[],
    caseType: f.caseType ?? undefined,
    status: [],
    metric: 'CREATED',
    sort: 'createdAt,desc',
    page: 1,
  }
  if (source.kind === 'tile') params.metric = source.metric
  if (source.kind === 'cell') {
    params.category = source.category
    if (source.severity) params.severity = [source.severity]
    if (source.open) params.status = [...OPEN_STATUSES]
  }
  if (source.kind === 'day') {
    params.from = source.date
    params.to = source.date
    params.metric = source.metric
  }
  return { to: `/audit?${toSearch('audit', params).toString()}` }
}

function queueTarget(source: DrillSource, f: ReportFilters, today: string): DrillTarget | null {
  if (f.caseType) return null // the queue has no case-type filter (§3.2)
  const search = new URLSearchParams()
  let from = f.from
  let to = f.to
  let statuses: readonly CaseStatus[] = []
  let severity: readonly string[] = f.severity ?? []
  let category = f.categoryCode ?? undefined
  let overdue = false
  let hint: string | undefined

  if (source.kind === 'tile') {
    if (source.metric === 'RESOLVED' || source.metric === 'CLOSED') return null // backend OQ 13
    if (source.metric !== 'CREATED') {
      // backlog: only for the current backlog (period ends today), within the queue's 366-day created window (OQ 2)
      if (f.to !== today) return null
      from = minusDays(today, 365)
      to = today
      statuses = OPEN_STATUSES
      if (source.metric === 'CRITICAL') severity = ['CRITICAL']
      if (source.metric === 'OVERDUE') overdue = true
      hint = QUEUE_BACKLOG_HINT
    }
  } else if (source.kind === 'cell') {
    if (source.inactive) return null // the queue lists active categories only (OQ 4)
    category = source.category
    if (source.severity) severity = [source.severity]
    if (source.open) statuses = OPEN_STATUSES
  } else {
    if (source.metric !== 'CREATED') return null
    from = source.date
    to = source.date
  }
  const span = daysBetween(from, to)
  if (span === null || span < 0 || span > 366) return null
  search.set('from', from)
  search.set('to', to)
  for (const value of statuses) search.append('status', value)
  for (const value of severity) search.append('severity', value)
  if (category) search.set('category', category)
  if (overdue) search.set('overdue', '1')
  return { to: `/outbound?${search.toString()}`, hint }
}

/** The drill-down target of `source` for the echoed filters `f`, or null when it is not a link. */
export function drillTarget(source: DrillSource, f: ReportFilters | undefined, ctx: DrillContext): DrillTarget | null {
  if (!f || source.count <= 0) return null
  if (ctx.canAudit) return auditTarget(source, f)
  if (ctx.canQueue) return queueTarget(source, f, ctx.today)
  return null
}
