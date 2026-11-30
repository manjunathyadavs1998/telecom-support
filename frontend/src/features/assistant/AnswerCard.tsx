import { ArrowRight, Copy, Sparkles, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { AI_BADGE_LABEL, AI_BADGE_TEXT, copyText, declineText, linkText, turnTime } from '@/lib/assistantText'
import { cn } from '@/lib/utils'
import { usePermissions } from '@/permissions/usePermissions'
import type { AssistantAnswer } from '@/types/api'
import { AnswerMeta } from './AnswerMeta'
import { toRoute } from './assistantLinks'
import { SafeMarkdown } from './SafeMarkdown'

/**
 * One assistant answer (07-ai-assistant/frontend.md §3.1 answer card, §3.2; BUS-04.3–04.5). The AI badge is always shown.
 * ANSWER: body, period / freshness / sources, structured links. DECLINED: muted "Not answered" with the client reason text,
 * then the model text. Links are built by the client (labels are client text) and shown as links only with permission.
 */
export function AnswerCard({ answer }: { answer: AssistantAnswer }) {
  const { can } = usePermissions()
  const declined = answer.kind === 'DECLINED'
  const links = declined
    ? answer.declineReason === 'ACTION'
      ? [{ target: 'AUDIT' as const, filters: { period: 'CUSTOM' as const } }]
      : []
    : answer.links

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyText(answer))
      toast.success('Answer copied')
    } catch {
      toast.error("Couldn't copy. Select the text and copy it manually.")
    }
  }

  return (
    <article
      aria-label={declined ? 'Assistant: not answered' : 'Assistant answer'}
      className={cn('flex flex-col gap-3 rounded-xl border p-4', declined ? 'border-line bg-surface-2' : 'border-line bg-surface shadow-soft-sm')}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
          <Sparkles aria-hidden="true" className="size-4 text-primary" />
          Assistant <span className="text-muted-foreground">· {turnTime(answer.generatedAt)}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning-foreground">
            <TriangleAlert aria-hidden="true" className="size-3.5" />
            {/* Screen readers read the full sentence; sighted users see the short badge text (review M1, BUS-04.4). */}
            <span className="sr-only">{AI_BADGE_LABEL}</span>
            <span aria-hidden="true">{AI_BADGE_TEXT}</span>
          </span>
          <Button variant="ghost" size="sm" onClick={() => void copy()} aria-label="Copy answer">
            <Copy aria-hidden="true" className="size-4" /> Copy
          </Button>
        </span>
      </header>

      {declined ? (
        <div className="flex flex-col gap-1">
          <p className="font-medium text-foreground">Not answered</p>
          <p className="text-muted-foreground">{declineText(answer.declineReason)}</p>
        </div>
      ) : null}

      <SafeMarkdown markdown={answer.answerMarkdown} />

      {declined ? null : <AnswerMeta period={answer.period} dataAsOf={answer.dataAsOf} sources={answer.sources} />}

      {links.length > 0 ? (
        <ul aria-label="Related screens" className="flex flex-wrap gap-2">
          {links.map((link, index) => {
            const route = toRoute(link, can)
            if (!route) return null
            const label = linkText(link.target)
            return (
              <li key={`${link.target}-${index}`}>
                {route.allowed ? (
                  <Button asChild variant="outline" size="sm">
                    <Link to={route.to}>
                      {label} <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </Button>
                ) : (
                  <span className="text-sm text-muted-foreground">{label}</span>
                )}
              </li>
            )
          })}
        </ul>
      ) : null}
    </article>
  )
}
