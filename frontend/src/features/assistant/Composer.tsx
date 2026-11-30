import { zodResolver } from '@hookform/resolvers/zod'
import { Send, Square } from 'lucide-react'
import { useEffect, useId, useState, type KeyboardEvent, type Ref } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { countdownText, PII_HINT, QUESTION_COUNTER_FROM, QUESTION_MAX } from '@/lib/assistantText'

const MOBILE = /(?:\+91[\s-]?\d{10}\b)|(?:\b\d{10}\b)/
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/

/** Composer (07-ai-assistant/frontend.md §6; OQ 2, OQ 3): trimmed 1–1000 chars, no mobile number or email address. */
export const questionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Enter a question')
    .superRefine((value, ctx) => {
      if (value.length > QUESTION_MAX) {
        ctx.addIssue({ code: 'custom', message: `Keep it under ${QUESTION_MAX} characters (${value.length} now)` })
      } else if (MOBILE.test(value) || EMAIL.test(value)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Remove personal data such as mobile numbers or email addresses: the assistant only answers aggregate questions.',
        })
      }
    }),
})

type QuestionInput = z.input<typeof questionSchema>

type ComposerProps = {
  draft: string
  onDraftChange: (draft: string) => void
  onSubmit: (question: string) => void
  onStop: () => void
  pending: boolean
  /** Epoch ms until which [Send] is disabled (429). */
  retryAt: number | null
  /** A server field error for `question` (400). */
  serverError: string | null
  textareaRef?: Ref<HTMLTextAreaElement>
}

/** Whole seconds left until `retryAt` (the 429 deadline), ticking each second; 0 when over (§3.1). */
export function useSecondsLeft(retryAt: number | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (retryAt === null || retryAt <= Date.now()) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])
  return retryAt === null ? 0 : Math.max(0, Math.ceil((retryAt - now) / 1000))
}

/**
 * The question box (§3.1, §4, §9): Enter sends, Shift+Enter adds a line, Escape stops a pending answer. [Send] becomes
 * [Stop] while an answer is pending and stays disabled during a 429 countdown. The draft lives in the store, so it
 * survives leaving the page; it is cleared by the page only after a 200.
 */
export function Composer({ draft, onDraftChange, onSubmit, onStop, pending, retryAt, serverError, textareaRef }: ComposerProps) {
  const id = useId()
  const form = useForm<QuestionInput>({ resolver: zodResolver(questionSchema), defaultValues: { question: draft } })
  const value = useWatch({ control: form.control, name: 'question' })
  const secondsLeft = useSecondsLeft(retryAt)
  const waiting = secondsLeft > 0

  // The page changes the draft (chip, restore after 429/404, clear after 200): mirror it into the form.
  useEffect(() => {
    if (form.getValues('question') !== draft) form.setValue('question', draft)
  }, [draft, form])

  useEffect(() => {
    if (serverError) form.setError('question', { type: 'server', message: serverError })
  }, [serverError, form])

  const submit = form.handleSubmit(
    ({ question }) => {
      if (pending || waiting) return
      onSubmit(question.trim())
    },
    () => form.setFocus('question'),
  )

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape' && pending) {
      event.preventDefault()
      onStop()
    } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
  }

  const counterId = `${id}-counter`
  const hintId = `${id}-hint`
  return (
    <Form {...form}>
      <form noValidate onSubmit={(event) => void submit(event)} aria-label="Ask the assistant" className="flex flex-col gap-2">
        <FormField
          control={form.control}
          name="question"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="sr-only">Ask a question</FormLabel>
              <div className="flex items-end gap-2">
                <FormControl aria-describedby={`${hintId} ${counterId}`}>
                  <Textarea
                    {...field}
                    ref={(element) => {
                      field.ref(element)
                      if (typeof textareaRef === 'function') textareaRef(element)
                      else if (textareaRef) textareaRef.current = element
                    }}
                    rows={2}
                    placeholder="Ask a question"
                    className="max-h-48 min-h-12 flex-1 resize-y"
                    onChange={(event) => {
                      field.onChange(event)
                      onDraftChange(event.target.value)
                    }}
                    onKeyDown={onKeyDown}
                  />
                </FormControl>
                {pending ? (
                  <Button type="button" variant="outline" onClick={onStop}>
                    <Square aria-hidden="true" className="size-4" /> Stop
                  </Button>
                ) : (
                  <Button type="submit" disabled={waiting}>
                    <Send aria-hidden="true" className="size-4" /> Send
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-start justify-between gap-2 text-sm text-muted-foreground">
                <p id={hintId}>{waiting ? `You can ask again in ${countdownText(secondsLeft)}.` : PII_HINT}</p>
                <p id={counterId} className={value.length > QUESTION_MAX ? 'text-destructive' : undefined}>
                  {value.length >= QUESTION_COUNTER_FROM ? `${value.length} / ${QUESTION_MAX}` : ''}
                </p>
              </div>
              <FormMessage />
            </FormItem>
          )}
        />
      </form>
    </Form>
  )
}
