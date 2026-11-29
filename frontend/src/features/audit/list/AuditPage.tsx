import { Download, Inbox, RefreshCw, ShieldAlert } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { Pagination } from '@/components/data/Pagination'
import { INVALID_LINK_NOTICE, LIST_PAGE_SIZE } from '@/components/data/useListParams'
import { PageContainer } from '@/components/layout/PageContainer'
import { EmptyState } from '@/components/states/EmptyState'
import { ErrorState } from '@/components/states/ErrorState'
import { LoadingState } from '@/components/states/LoadingState'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useReportCategories } from '@/features/analytics/dashboard/queries'
import { ReportFilterBar } from '@/features/analytics/shared/ReportFilterBar'
import { emptyFilters, useReportParams } from '@/features/analytics/shared/useReportParams'
import { formatDateTime } from '@/lib/format'
import { metricText, periodText, REPORT_SORTS } from '@/lib/reportText'
import { ForbiddenPage } from '@/pages/ForbiddenPage'
import { Can } from '@/permissions/Can'
import { usePermissions } from '@/permissions/usePermissions'
import { ApiError } from '@/services/api/errors'
import type { ReportCasePage } from '@/types/api'
import { ExportDialog } from '../export/ExportDialog'
import { AuditTable } from './AuditTable'
import { useReportCases } from './queries'

/**
 * Audit case list `/audit` (05-business/frontend.md §3.3; BUS-03.1/03.2, BUS-02.2, NFR-PRIV): filters, sort and page in the URL,
 * the echoed window in the caption, masked contact; customer details and a "views are logged" notice only for `.pii` holders.
 * No focus refetch (each `.pii` load is audited, R8); [Refresh] instead. Export (A7) opens the dialog with the applied filters.
 */
export function AuditPage() {
  const location = useLocation()
  const sortId = useId()
  const { can } = usePermissions()
  const { params, invalidNotice, setFilters, setPage } = useReportParams('audit')
  const query = useReportCases(params)
  const categories = useReportCategories()
  const [exportOpen, setExportOpen] = useState(false)
  /** §3.5: the 429 deadline lives here, so closing the dialog keeps the countdown. */
  const [retryUntil, setRetryUntil] = useState<number | null>(null)
  const exportButton = useRef<HTMLButtonElement>(null)

  const fresh = query.isSuccess && !query.isPlaceholderData ? query.data : undefined
  const [lastGood, setLastGood] = useState<ReportCasePage | undefined>(fresh)
  if (fresh && fresh !== lastGood) setLastGood(fresh)
  const error = query.isError ? query.error : null
  if (error instanceof ApiError && error.status === 403) return <ForbiddenPage />
  const filterError = error instanceof ApiError && error.status === 400 ? error : null
  const data = query.isError ? (filterError ? lastGood : undefined) : query.data

  const { page: _page, ...filters } = params
  const showCustomer = can(['reports.export.pii'])
  const anyFilter = params.severity.length + params.status.length > 0 || !!params.category || !!params.caseType || !!params.metric
  const from = location.pathname + location.search
  const defaultWindow = params.period === 'CUSTOM' && !params.from

  return (
    <PageContainer
      title="Audit & export"
      description="Every case with its lifecycle timestamps; open a case for its full history."
      actions={
        <Can allOf={['reports.export']}>
          <Button ref={exportButton} type="button" onClick={() => setExportOpen(true)} disabled={!data}>
            <Download aria-hidden="true" className="size-4" />
            Export CSV
          </Button>
        </Can>
      }
    >
      <ReportFilterBar
        kind="audit"
        params={params}
        setFilters={setFilters}
        categories={categories.data ?? []}
      />
      {invalidNotice ? (
        <Alert asChild>
          <output className="block">{INVALID_LINK_NOTICE}</output>
        </Alert>
      ) : null}
      {filterError ? (
        <Alert variant="destructive" className="block">
          {filterError.message}
        </Alert>
      ) : null}
      {showCustomer ? (
        <Alert className="flex items-start gap-2">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>Customer details are shown because you can export personal data. Each page you view is logged.</p>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {data ? `${data.totalItems.toLocaleString('en-IN')} ${data.totalItems === 1 ? 'case' : 'cases'}` : ' '}
          {data ? ` · ${metricText(data.filters.metric)} ${periodText(data.filters)} (IST)${defaultWindow ? ' (default)' : ''}` : ''}
          {data ? ` · Updated ${formatDateTime(data.generatedAt)} IST` : ''}
        </p>
        <div className="flex items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={sortId}>Sort</Label>
            <Select value={params.sort} onValueChange={(value) => setFilters({ ...filters, sort: value })}>
              <SelectTrigger id={sortId} className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REPORT_SORTS.map((sort) => (
                  <SelectItem key={sort.value} value={sort.value}>
                    {sort.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            <RefreshCw aria-hidden="true" className="size-4" />
            Refresh
          </Button>
        </div>
      </div>

      {error && !filterError ? (
        <ErrorState title="We couldn't load the cases" error={error} onRetry={() => void query.refetch()} />
      ) : !data && filterError ? (
        <EmptyState
          icon={<Inbox className="size-8" />}
          title="These filters can't be shown"
          action={
            <Button variant="outline" onClick={() => setFilters(emptyFilters('audit'))}>
              Clear all
            </Button>
          }
        />
      ) : !data ? (
        <LoadingState label="Loading cases" />
      ) : data.totalItems === 0 && params.page === 1 ? (
        <EmptyState
          icon={<Inbox className="size-8" />}
          title={anyFilter ? 'No cases match these filters' : 'No cases in this period'}
          action={
            anyFilter ? (
              <Button variant="outline" onClick={() => setFilters(emptyFilters('audit'))}>
                Clear all
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {data.items.length > 0 ? (
            <AuditTable rows={data.items} busy={query.isPlaceholderData} from={from} showCustomer={showCustomer} />
          ) : (
            <EmptyState
              icon={<Inbox className="size-8" />}
              title="This page is past the end of the list"
              action={
                <Button variant="outline" onClick={() => setPage(1)}>
                  Go to page 1
                </Button>
              }
            />
          )}
          <Pagination page={params.page} totalPages={data.totalPages} totalItems={data.totalItems} size={LIST_PAGE_SIZE} onPage={setPage} />
        </div>
      )}

      {data ? (
        <ExportDialog
          open={exportOpen}
          onOpenChange={(open) => {
            setExportOpen(open)
            if (!open) exportButton.current?.focus()
          }}
          params={params}
          page={data}
          canExportPii={showCustomer}
          retryUntil={retryUntil}
          onRateLimited={setRetryUntil}
        />
      ) : null}
    </PageContainer>
  )
}

export { AuditPage as Component }
