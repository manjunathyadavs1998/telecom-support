import { ArrowDown, LoaderCircle } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { askProblemText, countdownText, turnTime } from '@/lib/assistantText'
import { cn } from '@/lib/utils'
import type { AssistantTurn, Turn } from '@/stores/assistantStore'
import type { AssistantAnswer } from '@/types/api'

/** After this long the pending turn adds "This can take up to a minute." (§3.1). */
const SLOW_HINT_AFTER_MS = 10_000
/** "Near the bottom" tolerance for auto-scroll. */
const STICKY_PX = 48

export type TurnActions = {
  /** [Ask again] (stopped) and [Retry] (503 / 5xx): sends the same question as a new request. */
  onResend: (question: string) => void
  /** [Start a new conversation] (404): keeps the question as the new draft. */
  onRestart: (question: string) => void
  /** Seconds left in the 429 countdown (0 when over). */
  secondsLeft: number
  /** Renders a finished answer (AnswerCard, F6). */
  renderAnswer: (answer: AssistantAnswer) => ReactNode
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function PendingTurn() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_HINT_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div aria-busy="true" className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 p-3 text-sm text-muted-foreground">
      <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
      <span>
        Assistant is answering…{slow ? ' This can take up to a minute.' : ''}
      </span>
    </div>
  )
}

function ErrorTurn({ turn, actions }: { turn: AssistantTurn; actions: TurnActions }) {
  const error = turn.error!
  const text = askProblemText(error.kind, error.correlationId, error.detail)
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
      <p>
        {text}
        {error.kind === 'rateLimited' && actions.secondsLeft > 0 ? ` Try again in ${countdownText(actions.secondsLeft)}.` : ''}
      </p>
      {error.kind === 'unavailable' || error.kind === 'failed' ? (
        <div>
          <Button variant="outline" size="sm" onClick={() => actions.onResend(turn.question)}>
            Retry
          </Button>
        </div>
      ) : null}
      {error.kind === 'expired' ? (
        <div>
          <Button variant="outline" size="sm" onClick={() => actions.onRestart(turn.question)}>
            Start a new conversation
          </Button>
        </div>
      ) : null}
    </div>
  )
}

function StoppedTurn({ turn, actions }: { turn: AssistantTurn; actions: TurnActions }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 p-3 text-sm text-muted-foreground">
      <span>Stopped. No answer was saved.</span>
      <Button variant="outline" size="sm" onClick={() => actions.onResend(turn.question)}>
        Ask again
      </Button>
    </div>
  )
}

function AssistantTurnView({ turn, actions }: { turn: AssistantTurn; actions: TurnActions }) {
  switch (turn.status) {
    case 'pending':
      return <PendingTurn />
    case 'stopped':
      return <StoppedTurn turn={turn} actions={actions} />
    case 'error':
      return <ErrorTurn turn={turn} actions={actions} />
    case 'done':
      return <>{turn.answer ? actions.renderAnswer(turn.answer) : null}</>
  }
}

/**
 * The transcript (07-ai-assistant/frontend.md §4 MessageList, §9): an ordered list, not a live region (the page announces).
 * Each turn has a visually hidden h3 for heading navigation. A new turn scrolls into view unless the user scrolled up; then a
 * "New answer" button appears. Reduced motion → no smooth scroll.
 */
export function MessageList({ turns, actions }: { turns: readonly Turn[]; actions: TurnActions }) {
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const [unseen, setUnseen] = useState(false)
  const last = turns.at(-1)
  const lastKey = last ? `${last.id}:${last.role === 'assistant' ? last.status : 'user'}` : ''

  const scrollToEnd = () => {
    const element = scroller.current
    if (!element) return
    element.scrollTo({ top: element.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    setUnseen(false)
  }

  useLayoutEffect(() => {
    if (!lastKey) return
    if (atBottom.current) scrollToEnd()
    else setUnseen(true)
  }, [lastKey])

  const onScroll = () => {
    const element = scroller.current
    if (!element) return
    atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < STICKY_PX
    if (atBottom.current) setUnseen(false)
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto pr-1">
        <ol aria-label="Conversation" className="flex flex-col gap-4">
          {turns.map((turn) =>
            turn.role === 'user' ? (
              <li key={turn.id} className="flex flex-col items-end gap-1">
                <h3 className="sr-only">Your question, {turnTime(turn.at)}</h3>
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  You · {turnTime(turn.at)}
                </span>
                <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-xl bg-primary-soft px-3 py-2 text-foreground">
                  {turn.text}
                </p>
              </li>
            ) : (
              <li key={turn.id} className={cn('flex flex-col gap-1', turn.status === 'done' ? '' : 'max-w-[85%]')}>
                <h3 className="sr-only">Assistant answer, {turnTime(turn.at)}</h3>
                <AssistantTurnView turn={turn} actions={actions} />
              </li>
            ),
          )}
        </ol>
      </div>
      {unseen ? (
        <Button variant="outline" size="sm" onClick={scrollToEnd} className="absolute bottom-2 left-1/2 -translate-x-1/2">
          New answer <ArrowDown aria-hidden="true" className="size-4" />
        </Button>
      ) : null}
    </div>
  )
}
