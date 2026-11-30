import { http, HttpResponse } from 'msw'
import type { AssistantQuestion, AssistantSuggestionList } from '@/types/api'
import { cannedAnswer, SUGGESTIONS } from './cannedAnswers'
import { latency, overRateLimit, problem, scenarioOf, scenarioResponse, tooManyRequests, validationProblem } from './scenarios'

// 07-ai-assistant/frontend.md §7.3: the two draft endpoints (openapi.yaml), dev mock mode only.

const conversations = new Set<string>()

function jsonWithCorrelation(body: object): Response {
  return HttpResponse.json(body, { headers: { 'X-Correlation-Id': crypto.randomUUID() } })
}

export const assistantHandlers = [
  http.get('/api/v1/assistant/suggestions', async () => {
    await latency(null)
    const body: AssistantSuggestionList = { items: SUGGESTIONS }
    return jsonWithCorrelation(body)
  }),

  http.post('/api/v1/assistant/messages', async ({ request }) => {
    let body: Partial<AssistantQuestion>
    try {
      body = (await request.json()) as Partial<AssistantQuestion>
    } catch {
      return problem(400, 'validation', 'Validation failed', { detail: 'Malformed JSON body.' })
    }
    const question = typeof body.question === 'string' ? body.question : ''
    const scenario = scenarioOf(question)
    await latency(scenario)

    const invalid = validationProblem(question)
    if (invalid) return invalid
    if (overRateLimit()) return tooManyRequests()
    const failure = scenario ? scenarioResponse(scenario) : null
    if (failure) return failure

    const known = body.conversationId ?? null
    if (known !== null && !conversations.has(known)) {
      return problem(404, 'not-found', 'Not found', { detail: 'Conversation not found or expired.' })
    }
    const conversationId = known ?? crypto.randomUUID()
    conversations.add(conversationId)
    return jsonWithCorrelation(cannedAnswer(conversationId, question, scenario === 'html'))
  }),
]
