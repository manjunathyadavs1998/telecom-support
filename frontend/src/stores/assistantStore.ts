import { create } from 'zustand'
import type { AssistantAnswer } from '@/types/api'

/** 07-ai-assistant/frontend.md §3.1 OQ 5: questions per conversation. */
export const MAX_QUESTIONS_PER_CONVERSATION = 20

/** Why an assistant turn has no answer (§3.1 states table). */
export type TurnErrorKind = 'rateLimited' | 'unavailable' | 'failed' | 'expired' | 'invalid'

export type TurnError = {
  kind: TurnErrorKind
  correlationId: string | null
  /** Server `detail` for an unmapped 400 only; never model text. */
  detail?: string
}

export type UserTurn = { id: string; role: 'user'; text: string; at: string }

export type AssistantTurn = {
  id: string
  role: 'assistant'
  at: string
  /** The question this turn answers, for [Ask again] / [Retry] / restoring the draft. */
  question: string
  status: 'pending' | 'done' | 'stopped' | 'error'
  answer?: AssistantAnswer
  error?: TurnError
}

export type Turn = UserTurn | AssistantTurn

type AssistantState = {
  /** `me.id` of the user the transcript belongs to; another user resets it (§5). */
  ownerId: number | null
  conversationId: string | null
  turns: Turn[]
  draft: string
  /** Epoch ms until which [Send] stays disabled after a 429 (§3.1); kept here so leaving the page keeps it. */
  retryAt: number | null
  claim: (userId: number) => void
  setDraft: (draft: string) => void
  /** Appends the user turn and a pending assistant turn; returns the assistant turn id. */
  ask: (question: string) => string
  answer: (turnId: string, answer: AssistantAnswer) => void
  fail: (turnId: string, error: TurnError) => void
  stop: (turnId: string) => void
  setRetryAt: (retryAt: number | null) => void
  /** [New conversation] / expired conversation: clears the transcript, keeps the owner and the 429 deadline. */
  newConversation: (draft?: string) => void
  reset: () => void
}

let seq = 0
const nextId = () => `t${Date.now().toString(36)}-${(seq++).toString(36)}`

const EMPTY = { conversationId: null, draft: '', retryAt: null } as const

function patchTurn(turns: Turn[], turnId: string, patch: Partial<AssistantTurn>): Turn[] {
  return turns.map((turn) => (turn.id === turnId && turn.role === 'assistant' ? { ...turn, ...patch } : turn))
}

/**
 * The assistant transcript (07-ai-assistant/frontend.md §5). Session-only UI state: there is no GET for a conversation in
 * phase 1, so TanStack Query cannot refetch it, and component state would lose it when the user follows an answer link
 * (BUS-04.5). **Memory only** (no persist: questions may hold sensitive text). Reset on every session-end path (logout,
 * 401, cross-tab) and when another user claims it.
 */
export const useAssistantStore = create<AssistantState>()((set, get) => ({
  ownerId: null,
  ...EMPTY,
  turns: [],
  claim: (userId) => {
    if (get().ownerId !== userId) set({ ownerId: userId, ...EMPTY, turns: [] })
  },
  setDraft: (draft) => set({ draft }),
  ask: (question) => {
    const at = new Date().toISOString()
    const assistantId = nextId()
    set((state) => ({
      turns: [
        ...state.turns,
        { id: nextId(), role: 'user', text: question, at },
        { id: assistantId, role: 'assistant', at, question, status: 'pending' },
      ],
    }))
    return assistantId
  },
  answer: (turnId, answer) =>
    set((state) =>
      // A late answer for a turn that a reset / new conversation already removed is dropped, with its conversation id.
      state.turns.some((turn) => turn.id === turnId)
        ? {
            conversationId: answer.conversationId,
            turns: patchTurn(state.turns, turnId, { status: 'done', answer, at: answer.generatedAt }),
          }
        : {},
    ),
  fail: (turnId, error) => set((state) => ({ turns: patchTurn(state.turns, turnId, { status: 'error', error }) })),
  stop: (turnId) => set((state) => ({ turns: patchTurn(state.turns, turnId, { status: 'stopped' }) })),
  setRetryAt: (retryAt) => set({ retryAt }),
  newConversation: (draft = '') => set({ conversationId: null, turns: [], draft }),
  reset: () => set({ ownerId: null, ...EMPTY, turns: [] }),
}))

/** Questions asked in the current conversation (the OQ 5 cap counts user turns). */
export function questionCount(turns: readonly Turn[]): number {
  return turns.filter((turn) => turn.role === 'user').length
}
