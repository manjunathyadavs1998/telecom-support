import { statusLabel } from '@/components/data/statusLabel'
import type { CaseHistoryEntry, CaseMetric, CaseStatus, ReportFilters, ReportPeriodKind, ReportScope } from '@/types/api'
import { formatDate, formatDateTime } from './format'

/**
 * Plain-language text for the business reports (05-business/frontend.md §3, §4; XC-08). Unknown codes read as the code itself
 * or "Other", never as an empty string.
 */

/** `map[key]` only for the map's own keys (a server value like `constructor` never reaches the prototype). */
function own<T>(map: Readonly<Record<string, T>>, key: string | null | undefined): T | undefined {
  return key != null && Object.hasOwn(map, key) ? map[key] : undefined
}

export const PERIOD_OPTIONS: readonly { value: ReportPeriodKind; label: string }[] = [
  { value: 'TODAY', label: 'Today' },
  { value: 'YESTERDAY', label: 'Yesterday' },
  { value: 'LAST_7_DAYS', label: 'Last 7 days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 days' },
  { value: 'CUSTOM', label: 'Custom range' },
]

export function periodLabel(period: string): string {
  return PERIOD_OPTIONS.find((option) => option.value === period)?.label ?? period
}

/** The echoed effective dates ("23 – 29 Nov 2026" or "29 Nov 2026"), never the client's own computation (§3.1). */
export function periodText(filters: Pick<ReportFilters, 'from' | 'to'>): string {
  if (filters.from === filters.to) return formatDate(filters.from)
  return `${formatDate(filters.from)} – ${formatDate(filters.to)}`
}

/** The six metrics in A1 order with tile labels (§3.1) and "Which cases" labels for the audit list (§3.3). */
export const METRICS: readonly { value: CaseMetric; key: 'created' | 'open' | 'resolved' | 'closed' | 'critical' | 'overdue'; label: string; which: string }[] = [
  { value: 'CREATED', key: 'created', label: 'Created', which: 'Created in the period' },
  { value: 'OPEN', key: 'open', label: 'Open', which: 'Open at period end' },
  { value: 'RESOLVED', key: 'resolved', label: 'Resolved', which: 'Resolved in the period' },
  { value: 'CLOSED', key: 'closed', label: 'Closed', which: 'Closed in the period' },
  { value: 'CRITICAL', key: 'critical', label: 'Critical', which: 'Open critical at period end' },
  { value: 'OVERDUE', key: 'overdue', label: 'Overdue', which: 'Overdue at period end' },
]

export function metricText(metric: string | null | undefined): string {
  return METRICS.find((m) => m.value === metric)?.label ?? 'Created'
}

export function metricWhichText(metric: string | null | undefined): string {
  return METRICS.find((m) => m.value === metric)?.which ?? 'Created in the period'
}

/** The one-line tile definition (BUS-01.5); backlog metrics name their as-of moment. */
export function metricHint(metric: CaseMetric, asOf: string, now: boolean): string {
  const at = now ? 'now' : formatDateTime(asOf)
  switch (metric) {
    case 'CREATED':
      return 'Opened in the period'
    case 'OPEN':
      return `Not resolved, as of ${at}`
    case 'RESOLVED':
      return 'Resolved in the period'
    case 'CLOSED':
      return 'Closed in the period'
    case 'CRITICAL':
      return `Open and critical, as of ${at}`
    case 'OVERDUE':
      return `Open past the SLA, as of ${at}`
  }
}

export function scopeText(scope: ReportScope | string): string {
  return scope === 'QUEUE' ? "Your queue (your, your team's and unassigned cases)" : 'Organisation'
}

/** The A5 sort whitelist (backend R6) in display order; the first is the default. */
export const REPORT_SORTS: readonly { value: string; label: string }[] = [
  { value: 'createdAt,desc', label: 'Created newest' },
  { value: 'createdAt,asc', label: 'Created oldest' },
  { value: 'updatedAt,desc', label: 'Updated newest' },
  { value: 'updatedAt,asc', label: 'Updated oldest' },
  { value: 'slaDueAt,asc', label: 'SLA due soonest' },
  { value: 'slaDueAt,desc', label: 'SLA due latest' },
  { value: 'resolvedAt,desc', label: 'Resolved newest' },
  { value: 'resolvedAt,asc', label: 'Resolved oldest' },
  { value: 'closedAt,desc', label: 'Closed newest' },
  { value: 'closedAt,asc', label: 'Closed oldest' },
  { value: 'severity,desc', label: 'Severity highest' },
  { value: 'severity,asc', label: 'Severity lowest' },
]

const AUDIT_ACTION: Record<string, string> = {
  CASE_CREATED: 'Case created',
  CASE_ASSIGNED: 'Assignment changed',
  CASE_STATUS_CHANGED: 'Status changed',
  CASE_NOTE_ADDED: 'Note added',
  CASE_REOPENED: 'Case reopened',
}

export function auditActionText(action: string): string {
  return own(AUDIT_ACTION, action) ?? action
}

function statusText(value: string | null | undefined): string {
  if (!value) return '—'
  try {
    return statusLabel({ kind: 'caseInternal', value: value as CaseStatus })
  } catch {
    return value
  }
}

/** What happened in one history entry (§3.4). */
export function historyText(entry: CaseHistoryEntry): string {
  if (entry.source === 'AUDIT') return auditActionText(entry.kind)
  switch (entry.kind) {
    case 'CREATED':
      return 'Case created'
    case 'STATUS_CHANGED':
      return `Status: ${statusText(entry.fromValue)} → ${statusText(entry.toValue)}`
    case 'ASSIGNED':
      return `Assigned: ${entry.fromValue ?? 'Unassigned'} → ${entry.toValue ?? 'Unassigned'}`
    default:
      return entry.kind
  }
}

const DETAIL_LABEL: Record<string, string> = {
  mode: 'How',
  from: 'From',
  to: 'To',
  closureType: 'Closure',
  source: 'Source',
  fromUserId: 'From user',
  toUserId: 'To user',
  reason: 'Reason',
  remarks: 'Remarks',
}

/** Audit `details` keys whose values are free text and may hold personal data (backend R7). */
export const FREE_TEXT_DETAILS: ReadonlySet<string> = new Set(['reason', 'remarks'])

export function detailLabel(key: string): string {
  return own(DETAIL_LABEL, key) ?? key
}

const DETAIL_VALUE: Record<string, string> = {
  REASSIGN: 'Reassigned',
  ASSIGN: 'Assigned',
  CLAIM: 'Claimed',
  request: 'By a person',
  auto_close: 'Automatically',
  CUSTOMER_CONFIRMED: 'Customer confirmed',
  WINDOW_ELAPSED: 'Verification window elapsed',
}

export function detailValue(key: string, value: string | null | undefined): string {
  if (value == null) return '—'
  if (key === 'from' || key === 'to') return statusText(value)
  return own(DETAIL_VALUE, value) ?? value
}
