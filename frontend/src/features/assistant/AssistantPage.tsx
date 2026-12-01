import { MessageSquareText, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { PageContainer } from '@/components/layout/PageContainer'
import { Panel } from '@/components/layout/Panel'
import { EmptyState } from '@/components/states/EmptyState'
import { ErrorState } from '@/components/states/ErrorState'
import { LoadingState } from '@/components/states/LoadingState'
import { Alert } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useMeQuery } from '@/features/authentication/meQuery'
import { announceText, askProblem, askProblemText } from '@/lib/assistantText'
import { ForbiddenPage } from '@/pages/ForbiddenPage'
import { ApiError } from '@/services/api/errors'
import { useSubmitGuard } from '@/services/api/idempotency'
import { MAX_QUESTIONS_PER_CONVERSATION, questionCount, useAssistantStore } from '@/stores/assistantStore'
import type { AssistantAnswer } from '@/types/api'
import { AnswerCard } from './AnswerCard'
import { Composer } from './Composer'
import { MessageList } from './MessageList'
import { useAskAssistant, useAssistantSuggestions } from './queries'
import { SuggestionChips } from './SuggestionChips'
import { useSecondsLeft } from './useSecondsLeft'

const MOCK_MODE = import.meta.env.DEV && import.meta.env.VITE_ASSISTANT_MOCK === '1'
const DEFAULT_RETRY_AFTER_SEC = 30

/**
 * The question in flight. Module scope, not a ref: leaving the page does not abort it (the answer lands in the store), and
 * [Stop] still works after coming back (review L3).
 */
let inFlight: AbortController | null = null

function renderAnswer(answer: AssistantAnswer): ReactNode {
  return <AnswerCard answer={answer} />
}

/**
 * AI assistant `/assistant` (07-ai-assistant/frontend.md §3.1; BUS-04.1, BUS-04.4, BUS-04.5, BUS-04.7). One question in
 * flight; the transcript lives in `assistantStore` (§5); every XC-03 state from the §3.1 table. The page owns the live
 * regions (§9): polite for progress and answers, assertive for 429 / 5xx.
 */
export function AssistantPage() {
  const { data: me } = useMeQuery()
  const suggestions = useAssistantSuggestions()
  const ask = useAskAssistant()
  const guard = useSubmitGuard()
  const store = useAssistantStore()
  const { claim } = store
  const secondsLeft = useSecondsLeft(store.retryAt)
  const textarea = useRef<HTMLTextAreaElement | null>(null)
  const [forbidden, setForbidden] = useState(false)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [polite, setPolite] = useState('')
  const [assertive, setAssertive] = useState('')

  useEffect(() => {
    if (me) claim(me.id)
  }, [me, claim])

  /** Clears first, so a repeat of the same text is announced again (review L5). */
  const announce = useCallback((setter: (text: string) => void, text: string) => {
    setter('')
    window.setTimeout(() => setter(text), 50)
  }, [])

  const send = useCallback(
    (question: string) => {
      const state = useAssistantStore.getState()
      if (questionCount(state.turns) >= MAX_QUESTIONS_PER_CONVERSATION) return
      if (state.retryAt !== null && state.retryAt > Date.now()) return
      void guard.run(async () => {
        setFieldError(null)
        const abort = new AbortController()
        inFlight = abort
        const turnId = state.ask(question)
        announce(setPolite, 'Sending question. Assistant is answering')
        try {
          const answer = await ask.mutateAsync({ question, conversationId: state.conversationId, signal: abort.signal })
          const s = useAssistantStore.getState()
          s.answer(turnId, answer)
          // Clear the draft only if it still holds the sent question: text typed while pending stays (review L1).
          if (s.draft.trim() === question) s.setDraft('')
          announce(setPolite, announceText(answer))
        } catch (error) {
          const s = useAssistantStore.getState()
          if (abort.signal.aborted) {
            s.stop(turnId)
            announce(setPolite, 'Stopped. No answer was saved.')
            return
          }
          const problem = askProblem(error)
          const correlationId = error instanceof ApiError ? error.correlationId : null
          if (problem.kind === 'forbidden') {
            setForbidden(true)
            return
          }
          if (problem.kind === 'invalid' && problem.fieldMessage) {
            // A field error belongs under the textarea, not in the transcript: drop the two turns, keep the question.
            if (s.draft === state.draft && (!s.draft || s.draft.trim() === question)) {
              useAssistantStore.setState((prev) => ({ turns: prev.turns.slice(0, -2) }))
              s.setDraft(question)
              setFieldError(problem.fieldMessage)
            } else {
              s.fail(turnId, { kind: 'invalid', correlationId, detail: problem.fieldMessage })
              announce(setAssertive, problem.fieldMessage)
            }
            textarea.current?.focus()
            return
          }
          const detail = problem.kind === 'invalid' && error instanceof ApiError ? error.message : undefined
          s.fail(turnId, { kind: problem.kind, correlationId, detail })
          if (problem.kind === 'rateLimited') {
            const wait = (error instanceof ApiError ? error.retryAfterSec : undefined) ?? DEFAULT_RETRY_AFTER_SEC
            s.setRetryAt(Date.now() + wait * 1000)
            if (s.draft === state.draft && !s.draft) s.setDraft(question)
          }
          const text = askProblemText(problem.kind, correlationId, detail)
          if (problem.kind === 'rateLimited' || problem.kind === 'failed' || problem.kind === 'unavailable') announce(setAssertive, text)
          else announce(setPolite, text)
        } finally {
          if (inFlight === abort) inFlight = null
          textarea.current?.focus()
        }
      })
    },
    [ask, guard, announce],
  )

  const stop = useCallback(() => inFlight?.abort(), [])

  const restart = useCallback((draft = '') => {
    inFlight?.abort()
    useAssistantStore.getState().newConversation(draft)
    setFieldError(null)
    setConfirmOpen(false)
    window.setTimeout(() => textarea.current?.focus(), 0)
  }, [])

  const forbiddenLoad = suggestions.error instanceof ApiError && suggestions.error.status === 403
  if (forbidden || forbiddenLoad) return <ForbiddenPage />

  const frame = (children: ReactNode) => (
    <PageContainer
      title="AI assistant"
      description="Ask about case volumes, trends, categories and audit activity. Answers are aggregate only and read-only."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Beta</Badge>
          {MOCK_MODE ? <Badge className="border-warning/40 bg-warning/10 text-warning-foreground">Mock replies</Badge> : null}
          {store.turns.length > 0 ? (
            <Button variant="outline" onClick={() => setConfirmOpen(true)}>
              <Plus aria-hidden="true" className="size-4" /> New conversation
            </Button>
          ) : null}
        </div>
      }
    >
      {children}
    </PageContainer>
  )

  // §7.1 without the mock flag: the server has no assistant endpoints yet.
  if (suggestions.error instanceof ApiError && suggestions.error.status === 404) {
    return frame(<ErrorState title="The assistant isn't available on this server yet." error={suggestions.error} />)
  }
  // Until `claim` has run for this user, never show a transcript that may belong to someone else (review L4).
  if (!me || store.ownerId !== me.id) return <LoadingState label="Loading the assistant" />

  const pending = store.turns.some((turn) => turn.role === 'assistant' && turn.status === 'pending')
  const full = questionCount(store.turns) >= MAX_QUESTIONS_PER_CONVERSATION
  const busy = pending || guard.busy

  return frame(
    <>
      <div className="flex w-full flex-col gap-4">
        <Panel title="Conversation" className="flex h-[calc(100dvh-20rem)] min-h-80 flex-col">
          {store.turns.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText className="size-6" />}
              title="Ask a question about your case data"
              description={suggestions.isError ? "Suggestions couldn't load. You can still type your question below." : suggestions.data?.items.length ? 'Try one of these, or type your own below.' : 'Type your question below.'}
              action={
                suggestions.isError ? (
                  <Button variant="outline" disabled={suggestions.isFetching} onClick={() => void suggestions.refetch()}>
                    {suggestions.isFetching ? 'Loading suggestions…' : 'Retry suggestions'}
                  </Button>
                ) : <SuggestionChips
                  items={suggestions.data?.items}
                  loading={suggestions.isPending}
                  disabled={busy || secondsLeft > 0}
                  onPick={send}
                />
              }
            />
          ) : (
            <MessageList
              turns={store.turns}
              actions={{ onResend: send, onRestart: restart, secondsLeft, renderAnswer }}
            />
          )}
        </Panel>

        <div className="sticky bottom-0 bg-background pb-2 pt-1">
          {full ? (
            <Alert>
              <span className="flex-1">This conversation is full.</span>
              <Button size="sm" onClick={() => restart()}>
                New conversation
              </Button>
            </Alert>
          ) : (
            <Composer
              draft={store.draft}
              onDraftChange={store.setDraft}
              onSubmit={send}
              onStop={stop}
              pending={busy}
              retryAt={store.retryAt}
              serverError={fieldError}
              textareaRef={textarea}
            />
          )}
        </div>
      </div>

      <output aria-live="polite" className="sr-only">
        {polite}
      </output>
      <div aria-live="assertive" role="alert" className="sr-only">
        {assertive}
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start a new conversation?</AlertDialogTitle>
            <AlertDialogDescription>This one will be cleared.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => restart()}>New conversation</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>,
  )
}

export { AssistantPage as Component }
