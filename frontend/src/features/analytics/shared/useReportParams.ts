import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { LIST_PAGE_SIZE } from '@/components/data/useListParams'
import { todayIst, validateRange } from '@/lib/dateWindow'
import { METRICS, PERIOD_OPTIONS, REPORT_SORTS } from '@/lib/reportText'
import type { CaseExportRequest, CaseMetric, CaseStatus, CaseType, ReportPeriodKind, Severity } from '@/types/api'

export const REPORT_STATUSES: readonly CaseStatus[] = [
  'CREATED',
  'ASSIGNED',
  'IN_PROGRESS',
  'PENDING_CUSTOMER',
  'PENDING_EXTERNAL',
  'RESOLVED',
  'CLOSED',
  'REOPENED',
]
/** The six statuses that are not RESOLVED / CLOSED (backend M4). */
export const OPEN_STATUSES: readonly CaseStatus[] = ['CREATED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_CUSTOMER', 'PENDING_EXTERNAL', 'REOPENED']
export const REPORT_SEVERITIES: readonly Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
export const CASE_TYPES: readonly CaseType[] = ['REQUEST', 'COMPLAINT']
export const DEFAULT_REPORT_SORT = REPORT_SORTS[0]!.value

export type ReportKind = 'analytics' | 'audit'

/** The report filters kept in the URL (05-business/frontend.md §3.1 Filters, §3.3, §4). */
export type ReportFilterValues = {
  period: ReportPeriodKind
  /** CUSTOM only; both or neither (neither = the server's default window). */
  from?: string
  to?: string
  category?: string
  severity: readonly Severity[]
  caseType?: CaseType
  /** Audit list only. */
  status: readonly CaseStatus[]
  metric?: CaseMetric
  sort: string
}

export type ReportParams = ReportFilterValues & { page: number }

/** A1–A3 default LAST_7_DAYS; A5/A7 default CUSTOM with the server's last 3 months (backend §3 Period). */
export function defaultPeriod(kind: ReportKind): ReportPeriodKind {
  return kind === 'analytics' ? 'LAST_7_DAYS' : 'CUSTOM'
}

export function emptyFilters(kind: ReportKind): ReportFilterValues {
  return { period: defaultPeriod(kind), severity: [], status: [], sort: DEFAULT_REPORT_SORT }
}

const PERIODS = new Set<string>(PERIOD_OPTIONS.map((option) => option.value))
const METRIC_VALUES = new Set<string>(METRICS.map((metric) => metric.value))
const SORTS = new Set<string>(REPORT_SORTS.map((sort) => sort.value))
const CATEGORY = /^[A-Z0-9_]{1,32}$/
const PAGE = /^\d+$/

type Parsed = { params: ReportParams; invalid: boolean; clean: URLSearchParams }

/** URL → validated params; invalid values are dropped. Also validates the assistant's answer links (07 frontend.md §3.2). */
export function parse(kind: ReportKind, search: URLSearchParams, today: string): Parsed {
  let invalid = false
  const params: ReportParams = { ...emptyFilters(kind), page: 1 }

  const period = search.get('period')
  if (period !== null) {
    if (PERIODS.has(period)) params.period = period as ReportPeriodKind
    else invalid = true
  }
  const from = search.get('from')
  const to = search.get('to')
  if (from !== null || to !== null) {
    // §6: dates only with CUSTOM, both present, from ≤ to, ≤ 366 days, to ≤ today (IST)
    if (params.period === 'CUSTOM' && from !== null && to !== null && validateRange({ from, to }, { today }) === null) {
      params.from = from
      params.to = to
    } else {
      invalid = true
    }
  }
  const category = search.get('category')
  if (category !== null) {
    // unknown but well-formed codes are kept: inactive categories are valid on A5 (§4)
    if (CATEGORY.test(category)) params.category = category
    else invalid = true
  }
  const severities = search.getAll('severity')
  if (severities.some((value) => !REPORT_SEVERITIES.includes(value as Severity))) invalid = true
  params.severity = REPORT_SEVERITIES.filter((value) => severities.includes(value))
  const caseType = search.get('caseType')
  if (caseType !== null) {
    if (CASE_TYPES.includes(caseType as CaseType)) params.caseType = caseType as CaseType
    else invalid = true
  }
  if (kind === 'audit') {
    const statuses = search.getAll('status')
    if (statuses.some((value) => !REPORT_STATUSES.includes(value as CaseStatus))) invalid = true
    params.status = REPORT_STATUSES.filter((value) => statuses.includes(value))
    const metric = search.get('metric')
    if (metric !== null) {
      if (METRIC_VALUES.has(metric)) params.metric = metric as CaseMetric
      else invalid = true
    }
    const sort = search.get('sort')
    if (sort !== null) {
      if (SORTS.has(sort)) params.sort = sort
      else invalid = true
    }
    const page = search.get('page')
    if (page !== null) {
      const value = PAGE.test(page) ? Number(page) : Number.NaN
      if (Number.isSafeInteger(value) && value >= 1) params.page = value
      else invalid = true
    }
  } else if (['status', 'metric', 'sort', 'page'].some((key) => search.has(key))) {
    invalid = true
  }
  return { params, invalid, clean: toSearch(kind, params) }
}

/** The URL for `params` (defaults omitted). Also used to build drill-down links (§3.2). */
export function toSearch(kind: ReportKind, p: ReportParams): URLSearchParams {
  const search = new URLSearchParams()
  if (p.period !== defaultPeriod(kind) || (p.period === 'CUSTOM' && p.from && p.to)) search.set('period', p.period)
  if (p.period === 'CUSTOM' && p.from && p.to) {
    search.set('from', p.from)
    search.set('to', p.to)
  }
  if (p.category) search.set('category', p.category)
  for (const value of p.severity) search.append('severity', value)
  if (p.caseType) search.set('caseType', p.caseType)
  if (kind === 'audit') {
    for (const value of p.status) search.append('status', value)
    if (p.metric) search.set('metric', p.metric)
    if (p.sort !== DEFAULT_REPORT_SORT) search.set('sort', p.sort)
    if (p.page > 1) search.set('page', String(p.page))
  }
  return search
}

/** The query of A1–A3 (analytics) or A5 (audit; page 0-based). Also the query key part, so equal filters share a cache entry. */
export function toQuery(kind: ReportKind, p: ReportParams) {
  return {
    period: p.period,
    ...(p.period === 'CUSTOM' && p.from && p.to ? { from: p.from, to: p.to } : {}),
    ...(p.category ? { categoryCode: p.category } : {}),
    ...(p.severity.length > 0 ? { severity: [...p.severity] } : {}),
    ...(p.caseType ? { caseType: p.caseType } : {}),
    ...(kind === 'audit'
      ? {
          ...(p.status.length > 0 ? { status: [...p.status] } : {}),
          ...(p.metric ? { metric: p.metric } : {}),
          page: p.page - 1,
          size: LIST_PAGE_SIZE,
          sort: p.sort,
        }
      : {}),
  }
}

/** The A7 body for the applied audit filters (§3.5). */
export function toExportBody(p: ReportParams, includePii: boolean): CaseExportRequest {
  return {
    period: p.period,
    ...(p.period === 'CUSTOM' && p.from && p.to ? { from: p.from, to: p.to } : {}),
    ...(p.category ? { categoryCode: p.category } : {}),
    ...(p.severity.length > 0 ? { severity: [...p.severity] } : {}),
    ...(p.caseType ? { caseType: p.caseType } : {}),
    ...(p.status.length > 0 ? { status: [...p.status] } : {}),
    ...(p.metric ? { metric: p.metric } : {}),
    includePii,
  }
}

/**
 * Report URL state (§4; XC-04), following `useQueueParams`: invalid params are dropped from the URL (replace) with the
 * invalid-link notice; a filter change resets the page.
 */
export function useReportParams(kind: ReportKind) {
  const [search, setSearch] = useSearchParams()
  const today = todayIst()
  const { params, invalid, clean } = useMemo(() => parse(kind, search, today), [kind, search, today])
  const [noticeShown, setNoticeShown] = useState(false)
  if (invalid && !noticeShown) setNoticeShown(true)

  useEffect(() => {
    if (invalid) setSearch(clean, { replace: true })
  }, [invalid, clean, setSearch])

  const setFilters = useCallback(
    (filters: ReportFilterValues) => {
      setNoticeShown(false)
      setSearch(toSearch(kind, { ...filters, page: 1 }))
    },
    [kind, setSearch],
  )
  const setPage = useCallback(
    (page: number) => setSearch(toSearch(kind, { ...params, page: Math.max(1, page) })),
    [kind, params, setSearch],
  )

  return {
    params,
    invalidNotice: invalid || noticeShown,
    dismissNotice: useCallback(() => setNoticeShown(false), []),
    setFilters,
    setPage,
  }
}
