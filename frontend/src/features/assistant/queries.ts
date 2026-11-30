import { useMutation, useQuery } from '@tanstack/react-query'
import { OWN_FORBIDDEN_HANDLING } from '@/app/queryClient'
import { api, apiClient } from '@/services/api/client'
import type { ApiError } from '@/services/api/errors'
import type { AssistantAnswer, AssistantSuggestionList } from '@/types/api'

/** Suggestions are static per release (07-ai-assistant/frontend.md §5). */
const SUGGESTIONS_STALE_TIME_MS = 10 * 60_000

export const assistantKeys = {
  suggestions: ['assistant', 'suggestions'] as const,
}

/** `GET /api/v1/assistant/suggestions` (BUS-04.1). */
export function useAssistantSuggestions() {
  return useQuery<AssistantSuggestionList, ApiError>({
    queryKey: assistantKeys.suggestions,
    queryFn: ({ signal }) => api.call(apiClient.GET('/api/v1/assistant/suggestions', { signal })),
    staleTime: SUGGESTIONS_STALE_TIME_MS,
  })
}

export type AskVariables = { question: string; conversationId: string | null; signal: AbortSignal }

/**
 * `POST /api/v1/assistant/messages` (BUS-04.1, BUS-04.3–04.6). Read-only, so nothing is invalidated; never retried (each call
 * is a new audited question); the page renders its own 403 (`ForbiddenPage`), so the global forbidden toast stays out.
 */
export function useAskAssistant() {
  return useMutation<AssistantAnswer, ApiError, AskVariables>({
    mutationFn: ({ question, conversationId, signal }) =>
      api.call(
        apiClient.POST('/api/v1/assistant/messages', {
          body: conversationId ? { question, conversationId } : { question },
          signal,
        }),
      ),
    retry: 0,
    meta: OWN_FORBIDDEN_HANDLING,
  })
}
