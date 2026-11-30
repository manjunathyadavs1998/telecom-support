import { delay, HttpResponse } from 'msw'
import type { ProblemDetail } from '@/types/api'

// 07-ai-assistant/frontend.md §7.3: scenario triggers (question prefix) and the shared mock helpers.

const PROBLEM_BASE = 'https://telecom.example/problems/'
const BASE_LATENCY_MS = Number(import.meta.env.VITE_ASSISTANT_MOCK_LATENCY_MS ?? '1200') || 1200
const SLOW_LATENCY_MS = 15_000
const RATE_WINDOW_MS = 60_000
const RATE_LIMIT = 10
export const RETRY_AFTER_SEC = 30
export const MAX_QUESTION_LENGTH = 1000

export type Scenario = '429' | '500' | '503' | '404' | 'slow' | 'html'

/** `#429` … `#html` at the start of the question (case-insensitive), else null. */
export function scenarioOf(question: string): Scenario | null {
  const match = /^#(429|500|503|404|slow|html)\b/i.exec(question.trim())
  return match ? (match[1]!.toLowerCase() as Scenario) : null
}

/** Base latency ±30 % jitter; `#slow` waits 15 s. */
export function latency(scenario: Scenario | null): Promise<void> {
  if (scenario === 'slow') return delay(SLOW_LATENCY_MS)
  const jitter = 1 + (Math.random() * 0.6 - 0.3)
  return delay(Math.round(BASE_LATENCY_MS * jitter))
}

const askTimes: number[] = []

/** True when this question is the 11th or later in the last 60 s (the mock's per-tab rate limit). */
export function overRateLimit(now = Date.now()): boolean {
  while (askTimes.length > 0 && now - askTimes[0]! > RATE_WINDOW_MS) askTimes.shift()
  askTimes.push(now)
  return askTimes.length > RATE_LIMIT
}

/** An RFC 7807 response with `correlationId` in the body and `X-Correlation-Id` (00-overview §4). */
export function problem(
  status: number,
  slug: string,
  title: string,
  extra: Partial<ProblemDetail> = {},
  headers: Record<string, string> = {},
): Response {
  const id = crypto.randomUUID()
  const body: ProblemDetail = { type: PROBLEM_BASE + slug, title, status, correlationId: id, ...extra }
  return HttpResponse.json(body, {
    status,
    headers: { 'Content-Type': 'application/problem+json', 'X-Correlation-Id': id, ...headers },
  })
}

export function tooManyRequests(): Response {
  return problem(
    429,
    'too-many-requests',
    'Too many requests',
    { detail: 'Question rate limit reached.' },
    { 'Retry-After': String(RETRY_AFTER_SEC) },
  )
}

/** The error responses keyed by scenario; `slow` and `html` are answered normally (null). */
export function scenarioResponse(scenario: Scenario): Response | null {
  switch (scenario) {
    case '429':
      return tooManyRequests()
    case '500':
      return problem(500, 'internal', 'Internal error')
    case '503':
      return problem(503, 'dependency-unavailable', 'Service unavailable', { detail: 'The assistant model is unavailable.' })
    case '404':
      return problem(404, 'not-found', 'Not found', { detail: 'Conversation not found or expired.' })
    default:
      return null
  }
}

/** Server-side fallback of the composer rules (§6): empty or > 1000 chars → 400 validation on `question`. */
export function validationProblem(question: string): Response | null {
  const trimmed = question.trim()
  if (trimmed.length >= 1 && trimmed.length <= MAX_QUESTION_LENGTH) return null
  const message = trimmed.length === 0 ? 'must not be blank' : `size must be between 1 and ${MAX_QUESTION_LENGTH}`
  return problem(400, 'validation', 'Validation failed', { errors: [{ field: 'question', message }] })
}
