import { parse } from '@/features/analytics/shared/useReportParams'
import { todayIst } from '@/lib/dateWindow'
import type { AssistantLink, Permission } from '@/types/api'

const TARGETS = {
  ANALYTICS: { kind: 'analytics', path: '/analytics', permission: 'analytics.read' },
  AUDIT: { kind: 'audit', path: '/audit', permission: 'audit.read' },
} as const satisfies Record<AssistantLink['target'], { kind: 'analytics' | 'audit'; path: string; permission: Permission }>

export type AnswerRoute = { to: string; allowed: boolean }

/**
 * A structured answer link → its route (07-ai-assistant/frontend.md §3.2; BUS-04.5). The filters go through the 05 URL
 * parser, so the names and rules are the dashboards' own: an invalid value is dropped, and an invalid period or date range
 * drops the whole link (null). `metric` only for AUDIT. `allowed` = the user holds the target's permission; otherwise the page
 * shows the label without a link. The model never supplies a URL.
 */
export function toRoute(link: AssistantLink, can: (allOf: readonly Permission[]) => boolean, today = todayIst()): AnswerRoute | null {
  const target = TARGETS[link.target]
  if (!target) return null
  const { filters } = link
  const raw = new URLSearchParams()
  raw.set('period', filters.period)
  if (filters.from) raw.set('from', filters.from)
  if (filters.to) raw.set('to', filters.to)
  if (filters.category) raw.set('category', filters.category)
  for (const severity of filters.severity ?? []) raw.append('severity', severity)
  if (filters.caseType) raw.set('caseType', filters.caseType)
  if (link.target === 'AUDIT' && filters.metric) raw.set('metric', filters.metric)

  const { params, clean } = parse(target.kind, raw, today)
  if (params.period !== filters.period) return null
  const datesGiven = !!filters.from || !!filters.to
  if (datesGiven && (params.from !== filters.from || params.to !== filters.to)) return null

  const query = clean.toString()
  return { to: query ? `${target.path}?${query}` : target.path, allowed: can([target.permission]) }
}
