import type {
  AnswerPeriod,
  AssistantAnswer,
  AssistantDataSource,
  AssistantDeclineReason,
  AssistantLink,
  AssistantSuggestion,
  CaseMetric,
  ReportPeriodKind,
} from '@/types/api'

// 07-ai-assistant/frontend.md §7.3: canned replies. Numbers are fixed fakes; periods are computed from today in IST.

export const SUGGESTIONS: AssistantSuggestion[] = [
  { id: 'created-7-days', text: 'How many cases were created in the last 7 days?' },
  { id: 'critical-categories', text: 'Which categories had the most critical cases in the last 30 days?' },
  { id: 'overdue-now', text: 'Summarise overdue cases right now' },
  { id: 'trend-30-days', text: 'How did opened vs closed cases trend over the last 30 days?' },
  { id: 'yesterday-activity', text: "Summarise yesterday's case activity" },
]

const IST = 'Asia/Kolkata'
const DAY_MS = 86_400_000

type FixedPeriod = Exclude<ReportPeriodKind, 'CUSTOM'>

/** Today's IST calendar date as `YYYY-MM-DD`, shifted by `offsetDays`. */
function istDate(offsetDays = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date(Date.now() + offsetDays * DAY_MS))
}

function periodOf(kind: FixedPeriod): AnswerPeriod {
  switch (kind) {
    case 'TODAY':
      return { from: istDate(), to: istDate(), timeZone: IST }
    case 'YESTERDAY':
      return { from: istDate(-1), to: istDate(-1), timeZone: IST }
    case 'LAST_7_DAYS':
      return { from: istDate(-6), to: istDate(), timeZone: IST }
    case 'LAST_30_DAYS':
      return { from: istDate(-29), to: istDate(), timeZone: IST }
  }
}

function analytics(period: FixedPeriod): AssistantLink {
  return { target: 'ANALYTICS', filters: { period } }
}

function audit(period: FixedPeriod, metric: CaseMetric | null = null): AssistantLink {
  return { target: 'AUDIT', filters: { period, metric } }
}

type Canned = { period: FixedPeriod; sources: AssistantDataSource[]; links: AssistantLink[]; markdown: string }

const ANSWERS: { match: RegExp; reply: Canned }[] = [
  {
    match: /created.*7 days|7 days.*created/i,
    reply: {
      period: 'LAST_7_DAYS',
      sources: ['CASE_SUMMARY'],
      links: [analytics('LAST_7_DAYS')],
      markdown: [
        '**412 cases** were created in the last 7 days, about 59 a day. That is 6 % more than the 7 days before.',
        '',
        '| Status now | Cases |',
        '|---|---|',
        '| Open | 138 |',
        '| Resolved | 201 |',
        '| Closed | 73 |',
        '',
        '21 of them are critical and 9 are overdue.',
      ].join('\n'),
    },
  },
  {
    match: /categor|critical/i,
    reply: {
      period: 'LAST_30_DAYS',
      sources: ['CASE_DISTRIBUTION'],
      links: [analytics('LAST_30_DAYS'), audit('LAST_30_DAYS', 'CRITICAL')],
      markdown: [
        'In the last 30 days there were **64 critical cases**. Three categories account for 70 % of them:',
        '',
        '| Category | Critical cases | Share |',
        '|---|---|---|',
        '| Network outage | 22 | 34 % |',
        '| Billing dispute | 14 | 22 % |',
        '| SIM / activation | 9 | 14 % |',
      ].join('\n'),
    },
  },
  {
    match: /overdue/i,
    reply: {
      period: 'TODAY',
      sources: ['CASE_SUMMARY', 'CASE_REPORT_LIST'],
      links: [audit('TODAY', 'OVERDUE')],
      markdown: [
        '**17 cases** are overdue right now.',
        '',
        '- 6 are critical, 8 high, 3 medium.',
        '- The oldest has been past its due time for 3 days.',
        '- Network outage (7) and billing dispute (5) have the most.',
      ].join('\n'),
    },
  },
  {
    match: /trend|opened vs closed/i,
    reply: {
      period: 'LAST_30_DAYS',
      sources: ['CASE_TREND'],
      links: [analytics('LAST_30_DAYS')],
      markdown: [
        'Over the last 30 days **1,694 cases were opened and 1,611 closed**, so the open backlog grew by 83.',
        '',
        'Openings peaked in week 2 (an outage spike) and closures caught up in the last 10 days.',
      ].join('\n'),
    },
  },
  {
    match: /yesterday/i,
    reply: {
      period: 'YESTERDAY',
      sources: ['CASE_SUMMARY', 'CASE_HISTORY'],
      links: [analytics('YESTERDAY'), audit('YESTERDAY')],
      markdown: [
        'Yesterday **58 cases** were created, **47 resolved** and **31 closed**.',
        '',
        '- 4 new critical cases, all network outage.',
        '- 12 cases were reassigned and 3 reopened.',
      ].join('\n'),
    },
  },
]

const PERSONAL_DATA = /\b(name|phone|mobile|msisdn|email|address)\b|customer details/i
const ACTION = /\b(close|assign|reopen|update|delete|export|download)\b/i

const DECLINED_TEXT: Record<AssistantDeclineReason, string> = {
  PERSONAL_DATA: 'I can only work with aggregate case figures, so I cannot look up individual customers.',
  ACTION: 'I am read-only, so I cannot change cases or start an export.',
  OUT_OF_SCOPE: 'That question is outside the case, category, severity and audit data I can use.',
}

/** `#html` (§7.3): untrusted markup that the client must render as plain text (§8). */
const HTML_ANSWER = [
  'This answer contains markup that must not run:',
  '',
  '<script>alert("xss")</script>',
  '',
  '<img src=x onerror="alert(1)">',
  '',
  '[click me](javascript:alert(1)) and a raw URL https://example.com/phish',
  '',
  '**Bold text still renders.**',
].join('\n')

function base(conversationId: string): Pick<AssistantAnswer, 'conversationId' | 'messageId' | 'aiGenerated' | 'generatedAt'> {
  return { conversationId, messageId: crypto.randomUUID(), aiGenerated: true, generatedAt: new Date().toISOString() }
}

function answered(conversationId: string, reply: Canned): AssistantAnswer {
  return {
    ...base(conversationId),
    kind: 'ANSWER',
    declineReason: null,
    answerMarkdown: reply.markdown,
    period: periodOf(reply.period),
    dataAsOf: new Date(Date.now() - 2 * 60_000).toISOString(),
    sources: reply.sources,
    links: reply.links,
  }
}

function declined(conversationId: string, reason: AssistantDeclineReason): AssistantAnswer {
  return {
    ...base(conversationId),
    kind: 'DECLINED',
    declineReason: reason,
    answerMarkdown: DECLINED_TEXT[reason],
    period: null,
    dataAsOf: null,
    sources: [],
    links: [],
  }
}

/**
 * Picks the reply (§7.3): personal data, then action requests, then the canned answers, else out of scope. The word-boundary
 * ACTION pattern does not match "closed" or "opened", so the trend suggestion is still answered (review L7).
 */
export function cannedAnswer(conversationId: string, question: string, html: boolean): AssistantAnswer {
  if (html) return answered(conversationId, { period: 'TODAY', sources: ['CASE_SUMMARY'], links: [], markdown: HTML_ANSWER })
  if (PERSONAL_DATA.test(question)) return declined(conversationId, 'PERSONAL_DATA')
  if (ACTION.test(question)) return declined(conversationId, 'ACTION')
  const hit = ANSWERS.find((entry) => entry.match.test(question))
  return hit ? answered(conversationId, hit.reply) : declined(conversationId, 'OUT_OF_SCOPE')
}
