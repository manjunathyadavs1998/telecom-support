import { formatDate, formatDateTime, istFields } from '@/lib/format'
import { ApiError } from '@/services/api/errors'
import type { AnswerPeriod, AssistantAnswer, AssistantDataSource, AssistantDeclineReason, AssistantLink } from '@/types/api'

// 07-ai-assistant/frontend.md §3.1, §4: every user-facing text of the assistant screen (client text, never model text).

export const QUESTION_MAX = 1000
/** The character counter shows from here (§4 Composer). */
export const QUESTION_COUNTER_FROM = 900
export const AI_BADGE_TEXT = 'AI-generated · may be inaccurate'
export const AI_BADGE_LABEL = 'AI-generated answer, may be inaccurate'
export const PII_HINT = "Don't include customer names, mobile numbers or other personal data."

const SOURCE_TEXT: Record<AssistantDataSource, string> = {
  CASE_SUMMARY: 'Case summary',
  CASE_TREND: 'Case trend',
  CASE_DISTRIBUTION: 'Cases by category and severity',
  CASE_REPORT_LIST: 'Audit case list',
  CASE_HISTORY: 'Case history and audit log',
}

/** A data source label; an unknown code (newer server) is shown as the code. */
export function sourceText(source: AssistantDataSource | string): string {
  return SOURCE_TEXT[source as AssistantDataSource] ?? source
}

const DECLINE_TEXT: Record<AssistantDeclineReason, string> = {
  PERSONAL_DATA: 'I can only share aggregate figures, not customer details.',
  ACTION: "I can't change cases or start exports. Use Audit & export.",
  OUT_OF_SCOPE: 'I can answer questions about cases, categories, severity and audit activity.',
}

export function declineText(reason: AssistantDeclineReason | null | undefined): string {
  return reason ? DECLINE_TEXT[reason] : DECLINE_TEXT.OUT_OF_SCOPE
}

export function linkText(target: AssistantLink['target']): string {
  return target === 'ANALYTICS' ? 'Open in Analytics' : 'Open in Audit & export'
}

/** `10:15 IST` for a turn time. */
export function turnTime(iso: string): string {
  const instant = new Date(iso)
  if (Number.isNaN(instant.getTime())) return ''
  const { hour, minute } = istFields(instant)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} IST`
}

/** `23 Nov 2026 – 29 Nov 2026 · Asia/Kolkata (IST)`; one day shows once. */
export function periodText(period: AnswerPeriod | null | undefined): string {
  if (!period) return 'Period not stated'
  const range = period.from === period.to ? formatDate(period.from) : `${formatDate(period.from)} – ${formatDate(period.to)}`
  return `${range} · Asia/Kolkata (IST)`
}

export function freshnessText(dataAsOf: string | null | undefined): string {
  return dataAsOf ? `Data as of ${formatDateTime(dataAsOf)} IST` : 'Freshness not stated'
}

/** `m:ss` for the 429 countdown. */
export function countdownText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export type AskProblem = {
  kind: 'rateLimited' | 'unavailable' | 'failed' | 'expired' | 'invalid' | 'forbidden'
  /** Field error for `question` (400), if the server named it. */
  fieldMessage?: string
}

/** Maps an ask failure to a §3.1 state. */
export function askProblem(error: unknown): AskProblem {
  if (!(error instanceof ApiError)) return { kind: 'failed' }
  switch (error.status) {
    case 403:
      return { kind: 'forbidden' }
    case 429:
      return { kind: 'rateLimited' }
    case 503:
      return { kind: 'unavailable' }
    case 404:
      return { kind: 'expired' }
    case 400: {
      const field = error.fieldErrors.find((violation) => violation.field === 'question')
      return field ? { kind: 'invalid', fieldMessage: field.message } : { kind: 'invalid' }
    }
    default:
      return { kind: 'failed' }
  }
}

/** The turn error text (§3.1 states table). */
export function askProblemText(kind: AskProblem['kind'], correlationId: string | null, detail?: string): string {
  switch (kind) {
    case 'rateLimited':
      return "You've asked a lot of questions."
    case 'unavailable':
      return 'The assistant is unavailable right now. Try again later.'
    case 'expired':
      return 'This conversation has expired.'
    case 'invalid':
      return detail ?? "The assistant couldn't read that question."
    case 'forbidden':
      return "You don't have access to the assistant."
    case 'failed':
      return correlationId ? `The assistant couldn't answer (ref ${correlationId}).` : "The assistant couldn't answer."
  }
}

/** Plain text for [Copy]: the answer markdown and a footer with period, sources, freshness and the AI notice. */
export function copyText(answer: AssistantAnswer): string {
  const footer =
    answer.kind === 'ANSWER'
      ? [
          `Period ${periodText(answer.period)}`,
          `Sources ${answer.sources.map(sourceText).join(', ') || 'none'}`,
          freshnessText(answer.dataAsOf),
          'AI-generated, may be inaccurate',
        ]
      : [`Not answered: ${declineText(answer.declineReason)}`, 'AI-generated, may be inaccurate']
  return `${answer.answerMarkdown}\n\n${footer.join(' · ')}`
}

/** What the live region reads when an answer completes (§9): the first 300 characters of plain text. */
export function announceText(answer: AssistantAnswer): string {
  // Markdown syntax only: list markers, emphasis, headings, quotes, table pipes and rules. Hyphens and brackets in text
  // ("23 – 29 Nov", "(IST)") stay (review L6).
  const plain = answer.answerMarkdown
    .replace(/<[^>]*>/g, ' ')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, ' ')
    .replace(/[`*_#>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const head = answer.kind === 'DECLINED' ? `Not answered. ${declineText(answer.declineReason)} ` : ''
  const text = head + plain
  return text.length > 300 ? `${text.slice(0, 300)}… Full answer in the conversation.` : text
}
