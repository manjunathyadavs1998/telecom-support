import { CalendarRange, Clock, Database } from 'lucide-react'
import { freshnessText, periodText, sourceText } from '@/lib/assistantText'
import type { AssistantAnswer } from '@/types/api'

type AnswerMetaProps = Pick<AssistantAnswer, 'period' | 'dataAsOf' | 'sources'>

/**
 * Period, freshness and sources of an ANSWER (07-ai-assistant/frontend.md §3.1; BUS-04.4). A missing period or freshness is
 * shown as "not stated", never hidden.
 */
export function AnswerMeta({ period, dataAsOf, sources }: AnswerMetaProps) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3 text-sm text-muted-foreground">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1">
          <CalendarRange aria-hidden="true" className="size-4" />
          <span>Period {periodText(period)}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock aria-hidden="true" className="size-4" />
          <span>{freshnessText(dataAsOf)}</span>
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Database aria-hidden="true" className="size-4" />
        <span>Sources:</span>
        {sources.length === 0 ? (
          <span>none stated</span>
        ) : (
          <ul aria-label="Sources" className="flex flex-wrap gap-1.5">
            {sources.map((source) => (
              <li key={source} className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-xs text-text-2">
                {sourceText(source)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
