import { ArrowLeft, TriangleAlert } from 'lucide-react'
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router'
import { StatusBadge } from '@/components/data/StatusBadge'
import { Panel } from '@/components/layout/Panel'
import { PageContainer } from '@/components/layout/PageContainer'
import { ErrorState } from '@/components/states/ErrorState'
import { LoadingState } from '@/components/states/LoadingState'
import { Badge } from '@/components/ui/badge'
import { formatDateTime } from '@/lib/format'
import { caseTypeText, channelText, closureTypeText } from '@/lib/outboundText'
import { ForbiddenPage } from '@/pages/ForbiddenPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { ApiError } from '@/services/api/errors'
import type { ReportCaseRow } from '@/types/api'
import { reportKeys, useReportCaseHistory } from '../list/queries'
import { HistoryList } from './HistoryList'

const time = (iso: string | null | undefined) => (iso ? formatDateTime(iso) : '—')

function Lifecycle({ row }: { row: ReportCaseRow }) {
  const items: [string, string][] = [
    ['Type', caseTypeText(row.caseType)],
    ['Channel', channelText(row.channel)],
    ['Category', `${row.topCategoryName} › ${row.categoryName}`],
    ['Team', row.teamName ?? '—'],
    ['Assignee', row.assigneeName ?? 'Unassigned'],
    ['Created', time(row.createdAt)],
    ['First assigned', time(row.firstAssignedAt)],
    ['Response due', time(row.responseDueAt)],
    ['SLA due', time(row.slaDueAt)],
    ['Resolved', time(row.resolvedAt)],
    ['Closed', row.closedAt ? `${time(row.closedAt)} (${closureTypeText(row.closureType)})` : '—'],
    ['Reopened', `${row.reopenCount} ${row.reopenCount === 1 ? 'time' : 'times'}`],
    ['Last updated', time(row.updatedAt)],
    ['Contact', row.contactMsisdnMasked],
  ]
  if (row.customerName || row.customerRef) items.push(['Customer', [row.customerName, row.customerRef].filter(Boolean).join(' · ')])
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Case history `/audit/cases/:reference` (05-business/frontend.md §3.4; BUS-03.2, BR-03, BR-04): the lifecycle panel and the
 * merged activity + audit history (no notes). A 404 drops the cached entry and shows "was not found" with the back link.
 */
export function CaseHistoryPage() {
  const { reference = '' } = useParams()
  const location = useLocation()
  const queryClient = useQueryClient()
  const back = (location.state as { from?: string } | null)?.from ?? '/audit'
  const query = useReportCaseHistory(reference)
  const notFound = query.error instanceof ApiError && query.error.status === 404

  useEffect(() => {
    if (notFound) queryClient.removeQueries({ queryKey: reportKeys.case(reference) })
  }, [notFound, queryClient, reference])

  if (!reference) return <NotFoundPage />
  if (query.error instanceof ApiError && query.error.status === 403) return <ForbiddenPage />

  const backLink = (
    <Link to={back} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
      <ArrowLeft aria-hidden="true" className="size-4" />
      Back to cases
    </Link>
  )
  const row = query.data?.caseRow

  return (
    <PageContainer title={`Case ${reference} history`}>
      {backLink}
      {notFound && query.error ? (
        <ErrorState title={`Case ${reference} was not found`} error={query.error} />
      ) : query.error ? (
        <ErrorState title="We couldn't load this case" error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data || !row ? (
        <LoadingState label="Loading the case history" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-lg font-semibold">{row.reference}</span>
            <StatusBadge kind="caseInternal" value={row.status} />
            <StatusBadge kind="severity" value={row.severity} />
            {row.overdue ? (
              <Badge className="gap-1 border-destructive/40 bg-destructive/10 text-destructive">
                <TriangleAlert aria-hidden="true" className="size-3.5" />
                Overdue
              </Badge>
            ) : null}
          </div>
          <Panel title="Lifecycle">
            <Lifecycle row={row} />
          </Panel>
          <Panel title="History" description="Oldest first. Times in Asia/Kolkata (IST).">
            <HistoryList entries={query.data.entries} />
          </Panel>
        </>
      )}
    </PageContainer>
  )
}

export { CaseHistoryPage as Component }
