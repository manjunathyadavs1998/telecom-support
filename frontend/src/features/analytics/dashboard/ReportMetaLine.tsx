import { Info } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { formatDate, formatDateTime } from '@/lib/format'
import { periodText, scopeText } from '@/lib/reportText'
import type { ReportMeta } from '@/types/api'

/**
 * Freshness, zone and scope (05-business/frontend.md §3.1 Meta line; BUS-01.4, XC-05): the echoed dates, never the client's own
 * computation; a past period also names the as-of moment of the backlog tiles.
 */
export function ReportMetaLine({ meta }: { meta: ReportMeta }) {
  const past = new Date(meta.generatedAt).getTime() - new Date(meta.asOf).getTime() > 60_000
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-medium text-foreground">{periodText(meta.filters)}</span>
      {' · '}Updated {formatDateTime(meta.generatedAt)} IST{' · '}Times in Asia/Kolkata (IST){' · '}Scope: {scopeText(meta.scope)}
      {past ? ` · Open, critical and overdue are as of ${formatDateTime(meta.asOf)}` : ''}
    </p>
  )
}

/** BUS-02.4: one info notice per completeness reason, above the tiles. */
export function CompletenessNotice({ meta }: { meta: ReportMeta }) {
  const reasons = meta.completeness.reasons
  if (reasons.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {reasons.includes('CURRENT_DAY_IN_PROGRESS') ? (
        <Alert className="flex items-start gap-2">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>Today is still in progress: today&apos;s figures will change.</p>
        </Alert>
      ) : null}
      {reasons.includes('BEFORE_FIRST_CASE') ? (
        <Alert className="flex items-start gap-2">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>
            There is no data before{' '}
            {meta.completeness.dataAvailableFrom ? formatDate(meta.completeness.dataAvailableFrom) : 'the first recorded case'}: the
            period starts before the first recorded case.
          </p>
        </Alert>
      ) : null}
    </div>
  )
}
