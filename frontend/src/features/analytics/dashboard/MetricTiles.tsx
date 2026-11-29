import { TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { metricHint, METRICS } from '@/lib/reportText'
import { cn } from '@/lib/utils'
import type { CaseMetric, CaseMetricsSummary } from '@/types/api'
import type { DrillTarget } from './drillDown'

type MetricTilesProps = {
  summary: CaseMetricsSummary
  /** The tile's drill-down target, or null when the tile is plain text (§3.2). */
  drill: (metric: CaseMetric, count: number) => DrillTarget | null
}

const COUNT = new Intl.NumberFormat('en-IN')

/**
 * The six A1 tiles in A1 order (05-business/frontend.md §3.1 Tiles; BUS-01.1/01.5): label, count and a one-line definition. A
 * drillable tile is a link named "Overdue: 3 cases. View cases"; any other tile is plain text.
 */
export function MetricTiles({ summary, drill }: MetricTilesProps) {
  const now = new Date(summary.meta.generatedAt).getTime() - new Date(summary.meta.asOf).getTime() < 60_000
  return (
    <ul aria-label="Case counts" className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      {METRICS.map((m) => {
        const count = Number(summary[m.key] ?? 0)
        const danger = m.value === 'OVERDUE' && count > 0
        const target = drill(m.value, count)
        const body = (
          <>
            <span className="text-sm text-muted-foreground">{m.label}</span>
            <span className={cn('flex items-center gap-1 text-2xl font-semibold tabular-nums', danger && 'text-destructive')}>
              {danger ? <TriangleAlert aria-hidden="true" className="size-5" /> : null}
              {COUNT.format(count)}
            </span>
            <span className="text-xs text-muted-foreground">{metricHint(m.value, summary.meta.asOf, now)}</span>
          </>
        )
        const tile = cn(
          'flex h-full flex-col items-start gap-0.5 rounded-xl border border-line bg-surface p-3 text-left shadow-soft-sm',
          danger && 'border-destructive/40',
        )
        return (
          <li key={m.value}>
            {target ? (
              <Link
                to={target.to}
                aria-label={`${m.label}: ${COUNT.format(count)} ${count === 1 ? 'case' : 'cases'}. View cases${target.hint ? `. ${target.hint}` : ''}`}
                title={target.hint}
                className={cn(
                  tile,
                  'transition-soft hover:-translate-y-0.5 hover:bg-surface-hover hover:shadow-soft-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                )}
              >
                {body}
              </Link>
            ) : (
              <div className={tile}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
