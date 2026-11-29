import { ClipboardList, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { formatDateTime } from '@/lib/format'
import { detailLabel, detailValue, FREE_TEXT_DETAILS, historyText } from '@/lib/reportText'
import type { CaseHistoryEntry } from '@/types/api'

/**
 * A6 entries, oldest first (05-business/frontend.md §3.4 History; BUS-03.2, BR-03): time (IST), source, what happened, actor,
 * outcome when not SUCCESS, and the whitelisted details. Free text (only sent to `.pii` holders) is labelled "May contain
 * personal data". Every value renders as text, never HTML.
 */
export function HistoryList({ entries }: { entries: readonly CaseHistoryEntry[] }) {
  if (entries.length === 0) return <p className="text-muted-foreground">No history recorded.</p>
  return (
    <ol className="flex flex-col gap-3">
      {entries.map((entry, index) => {
        const details = Object.entries(entry.details ?? {}).filter(
          ([key]) => entry.source !== 'AUDIT' || !['from', 'to'].includes(key) || entry.kind !== 'CASE_STATUS_CHANGED',
        )
        const failed = entry.outcome === 'FAILURE' || entry.outcome === 'DENIED'
        return (
          <li key={`${entry.at}-${index}`} className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <time dateTime={entry.at} className="text-muted-foreground">
                {formatDateTime(entry.at)}
              </time>
              <Badge className="gap-1">
                {entry.source === 'AUDIT' ? <ShieldCheck aria-hidden="true" className="size-3.5" /> : <ClipboardList aria-hidden="true" className="size-3.5" />}
                {entry.source === 'AUDIT' ? 'Audit log' : 'Case activity'}
              </Badge>
              {failed ? (
                <Badge className="gap-1 border-destructive/40 bg-destructive/10 text-destructive">
                  <TriangleAlert aria-hidden="true" className="size-3.5" />
                  {entry.outcome === 'DENIED' ? 'Denied' : 'Failed'}
                </Badge>
              ) : null}
            </div>
            <p className="font-medium">
              {historyText(entry)}
              {entry.source === 'AUDIT' && entry.kind === 'CASE_STATUS_CHANGED' && entry.fromValue && entry.toValue
                ? `: ${detailValue('from', entry.fromValue)} → ${detailValue('to', entry.toValue)}`
                : ''}
            </p>
            <p className="text-sm text-muted-foreground">By {entry.actorName ?? 'System'}</p>
            {details.length > 0 ? (
              <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
                {details.map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt className="text-muted-foreground">
                      {detailLabel(key)}
                      {FREE_TEXT_DETAILS.has(key) ? <span className="block text-xs">May contain personal data</span> : null}
                    </dt>
                    <dd className="break-words">{detailValue(key, value)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
