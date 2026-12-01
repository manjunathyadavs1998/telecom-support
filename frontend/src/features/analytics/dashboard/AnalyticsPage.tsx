import { ChartColumn, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { INVALID_LINK_NOTICE } from '@/components/data/useListParams'
import { PageContainer } from '@/components/layout/PageContainer'
import { EmptyState } from '@/components/states/EmptyState'
import { LoadingState } from '@/components/states/LoadingState'
import { SectionErrorState } from '@/components/states/SectionErrorState'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { todayIst } from '@/lib/dateWindow'
import { formatDateTime } from '@/lib/format'
import { ForbiddenPage } from '@/pages/ForbiddenPage'
import { usePermissions } from '@/permissions/usePermissions'
import { ApiError } from '@/services/api/errors'
import type { ReportFilters } from '@/types/api'
import { ReportFilterBar } from '../shared/ReportFilterBar'
import { emptyFilters, useReportParams } from '../shared/useReportParams'
import { DistributionChart } from './DistributionChart'
import { drillTarget, type DrillContext, type DrillSource } from './drillDown'
import { MetricTiles } from './MetricTiles'
import { useCaseDistribution, useCaseSummary, useCaseTrend, useReportCategories } from './queries'
import { CompletenessNotice, ReportMetaLine } from './ReportMetaLine'
import { TrendCharts } from './TrendCharts'

/**
 * Dashboard `/analytics` (05-business/frontend.md §3.1; BUS-01, BUS-02, §8): period + filters in the URL, the six A1 tiles, the
 * meta line (freshness, IST, scope), completeness notices, the A2 trend charts and the A3 distribution, each panel with its own
 * loading / error state, and drill-down links (§3.2). Business users see the organisation; queue users their queue (server scope).
 */
export function AnalyticsPage() {
  const { params, invalidNotice, setFilters } = useReportParams('analytics')
  const { can } = usePermissions()
  const summary = useCaseSummary(params)
  const trend = useCaseTrend(params)
  const distribution = useCaseDistribution(params)
  const categories = useReportCategories()
  const [announcement, setAnnouncement] = useState('')

  const errors = [summary.error, trend.error, distribution.error]
  if (errors.some((e) => e instanceof ApiError && e.status === 403)) return <ForbiddenPage />
  const filterError = errors.find((e): e is ApiError => e instanceof ApiError && e.status === 400) ?? null

  const counts = summary.isPlaceholderData ? undefined : summary.data
  const meta = counts?.meta
  const fetching = summary.isFetching || trend.isFetching || distribution.isFetching
  const echo: ReportFilters | undefined = meta?.filters
  const ctx: DrillContext = { canAudit: can(['audit.read']), canQueue: can(['case.read.queue']), today: todayIst() }
  const drill = (source: DrillSource) => drillTarget(source, echo, ctx)
  const queueOnly = !ctx.canAudit && ctx.canQueue
  const anyFilter = !!params.category || params.severity.length > 0 || !!params.caseType

  const refresh = async () => {
    const results = await Promise.all([summary.refetch(), trend.refetch(), distribution.refetch()])
    setAnnouncement(
      results.every((r) => r.isSuccess)
        ? `Updated ${formatDateTime(new Date().toISOString())}`
        : "Couldn't refresh every panel. Try again.",
    )
  }

  const empty = meta?.empty ? (
    <EmptyState
      icon={<ChartColumn className="size-8" />}
      title="No cases in this period for these filters"
      action={
        anyFilter ? (
          <Button variant="outline" onClick={() => setFilters({ ...emptyFilters('analytics'), period: params.period, from: params.from, to: params.to })}>
            Clear filters
          </Button>
        ) : undefined
      }
      description={anyFilter ? undefined : 'Try a longer period.'}
    />
  ) : null

  const panelState = (query: { isPending: boolean; isPlaceholderData: boolean; error: ApiError | null; refetch: () => unknown }, label: string) =>
    query.error && !(query.error instanceof ApiError && query.error.status === 400) ? (
      <SectionErrorState title={`We couldn't load ${label}`} error={query.error} onRetry={() => void query.refetch()} />
    ) : query.error ? (
      <EmptyState icon={<ChartColumn className="size-8" />} title="These filters can't be shown" description="Change or clear the filters above." />
    ) : query.isPending || query.isPlaceholderData ? (
      <LoadingState label={`Loading ${label}`} />
    ) : (
      empty ?? undefined
    )

  return (
    <PageContainer title="Analytics" description="Case volumes, backlog and service levels for the selected period.">
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <ReportFilterBar
        kind="analytics"
        params={params}
        setFilters={setFilters}
        categories={categories.data ?? []}
        actions={
          <Button type="button" variant="outline" disabled={fetching} onClick={() => void refresh()}>
            <RefreshCw aria-hidden="true" className="size-4" />
            {fetching ? 'Updating…' : 'Refresh'}
          </Button>
        }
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

      {meta ? <ReportMetaLine meta={meta} /> : null}
      {meta ? <CompletenessNotice meta={meta} /> : null}
      {queueOnly && params.caseType ? (
        <Alert className="block">Drill-down to the queue is off while a case type is selected.</Alert>
      ) : null}

      <section aria-label="Case counts" className="flex flex-col gap-2">
        {counts ? (
          <MetricTiles summary={counts} drill={(metric, count) => drill({ kind: 'tile', metric, count })} />
        ) : summary.error && !filterError ? (
          <SectionErrorState title="We couldn't load the counts" error={summary.error} onRetry={() => void summary.refetch()} />
        ) : summary.error ? (
          <p className="text-sm text-muted-foreground">No counts for these filters.</p>
        ) : (
          <LoadingState label="Loading counts" />
        )}
      </section>

      <TrendCharts
        trend={trend.isPlaceholderData ? undefined : trend.data}
        state={panelState(trend, 'the trend')}
        drill={(date, metric, count) => drill({ kind: 'day', date, metric, count })}
      />
      <DistributionChart
        distribution={distribution.isPlaceholderData ? undefined : distribution.data}
        categories={categories.data ?? []}
        state={panelState(distribution, 'the categories')}
        drill={(source) => drill(source)}
      />
    </PageContainer>
  )
}

export { AnalyticsPage as Component }
