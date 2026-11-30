# 07 Business AI assistant — frontend design (UI first)

- Status: **Approved** (revision 1) · Date: 2026-11-30 · approved by user 2026-11-30: all open questions on their defaults (single JSON response, client-side PII block, 1000-char limit, `assistant.use` added to the 01 `Permission` enum); design review skipped
- BRD: BUS-04.1..BUS-04.7, BUS-02.3, §8 ("AI assistant (BUS-04)" row), BR-10, XC-01..XC-03, XC-08, NFR-PRIV, NFR-SEC, NFR-A11Y
- **Order deviation (user decision 2026-11-30):** this frontend design and build come **before** the slice 07 backend design. The UI calls a
  **draft** contract, [`openapi.yaml`](openapi.yaml) (owned by the future `backend.md`, Spring AI + MCP, [ADR 0004](../../adr/0004-spring-ai-mcp-assistant.md)
  Proposed), served in dev by MSW mocks (§7). Any contract change in the backend design is re-reviewed against this file before backend build.
- Contract addition in this branch: `assistant.use` appended to `Permission` in [`01-foundation/openapi.yaml`](../01-foundation/openapi.yaml)
  (server grant = backend design; dev mock grant = §7.2).
- Precedent (not restated): [`05-business/frontend.md`](../05-business/frontend.md) (states, 403 rule, `useReportParams` URL rules, `Can`,
  `ApiError.retryAfterSec` countdown, `lib/reportText`), [`01-foundation/frontend.md`](../01-foundation/frontend.md) §2 nav/guards, §7 client
  and logout, [`ui-refresh.md`](../ui-refresh.md) (tokens only, `Panel`, light theme, motion ≤ 250 ms). Tests **deferred** (user, 2026-11-27), §9.

## 1. Scope
**In:** `/assistant` chat screen (BUS-04.1/04.4/04.5/04.7), nav entry and forbidden state (BUS-04.2), draft contract + generated types, dev-only
MSW mocks with canned replies and error scenarios, safe markdown rendering, copy answer, new conversation.
**Out:** any backend code, model/provider choice, streaming transport (OQ 1), server-side history / conversation list (OQ 4), feedback
(thumbs), voice, file upload, export from the chat, dark theme. BUS-04.3/04.6 are **server** duties; the UI only avoids adding PII (§8).

Layout: `src/features/assistant/{AssistantPage,MessageList,Composer,AnswerCard,AnswerMeta,SuggestionChips,SafeMarkdown}.tsx`,
`features/assistant/{queries,assistantLinks}.ts`, `stores/assistantStore.ts`, `lib/assistantText.ts`, `src/mocks/**` (dev only, §7).

## 2. Routes and navigation
| Route (id) | Screen | Required | Nav entry · crumb · title | BRD |
|---|---|---|---|---|
| `/assistant` (`assistant`, nav, section **Business**, icon `Sparkles`, `slice: '07'`) | AI assistant | `assistant.use` | "AI assistant" · "AI assistant" | BUS-04.1, BUS-04.2, §8 |

`NavItem.slice` union gains `'07'`. No child routes; no conversation id in the URL (transcript is session-only, §5). No question text in any URL.

### 2.1 Role matrix (server-enforced later; the UI only reflects it, XC-01/02)
| Seed user (roles) | Nav "AI assistant" | `/assistant` | Answer links |
|---|---|---|---|
| CUSTOMER (any customer) | no | `ForbiddenPage` | — |
| IN001, IN002 (INBOUND_AGENT …) | no | `ForbiddenPage` | — |
| OUT001–OUT003 (OUTBOUND_AGENT) | no | `ForbiddenPage` | — |
| SUP001 (OUTBOUND_SUPERVISOR) | no | `ForbiddenPage` | — |
| BUS001 (BUSINESS_ANALYST) | yes | chat | `/analytics` (`analytics.read`) · `/audit` (`audit.read`) |
| AUD001 (BUSINESS_ANALYST + BUSINESS_AUDITOR) | yes (inherited via BUSINESS_ANALYST) | chat | same as BUS001 |

A link is rendered only if the user `Can` the target's permission; otherwise its text is shown without a link. A send that returns 403
(permission revoked mid-session) renders `ForbiddenPage` (05 403 rule).

## 3. Screens
### 3.1 Chat `/assistant` (BUS-04.1, BUS-04.4, BUS-04.5, BUS-04.7)
```
AI assistant  [Beta] [Mock replies]¹                                         [New conversation]
Ask about case volumes, trends, categories and audit activity. Answers are aggregate only and read-only.
┌ Panel "Conversation" (scrolls; fills the viewport height − header − composer) ────────────────────────┐
│ (empty) ✦ "Ask a question about your case data"  [chip][chip][chip][chip][chip]  ← SuggestionChips      │
│                                                         You · 10:15 IST  "How many cases …?" (right)  │
│ ┌ AnswerCard ───────────────────────────────────────────────────────────────────────────────────┐ │
│ │ Assistant · 10:15 IST                        [⚠ AI-generated · may be inaccurate]    [Copy]     │ │
│ │ <SafeMarkdown answer>                                                                           │ │
│ │ Period 23 – 29 Nov 2026 · Asia/Kolkata (IST) · Data as of 29 Nov 2026, 10:14 IST               │ │
│ │ Sources: Case summary · Case trend                                                              │ │
│ │ [Open in Analytics →] [Open in Audit & export →]                                                │ │
│ └────────────────────────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────────────────────────┘
[Composer: textarea "Ask a question" (Enter sends, Shift+Enter new line)            812 / 1000] [Send] | [Stop]
Don't include customer names, mobile numbers or other personal data.
```
¹ "Mock replies" badge only when `import.meta.env.VITE_ASSISTANT_MOCK === '1'` (dev), so canned numbers are never mistaken for data.

**Data:** `useAssistantSuggestions()` → `GET /api/v1/assistant/suggestions`; `useAskAssistant()` (`useMutation`) →
`POST /api/v1/assistant/messages` `{conversationId?, question}`. Transcript lives in `assistantStore` (§5).

**Flow:** submit → Zod (§6) → append user turn + pending assistant turn → POST (`AbortController`, `retry: 0`, `useSubmitGuard`) →
on 200 replace the pending turn with the answer and store `conversationId`. One question in flight; [Send] becomes [Stop] (aborts, turn
shows "Stopped. No answer was saved." + [Ask again]). Composer keeps focus after send; the draft clears only on 200.
**New conversation:** confirm only if the transcript is non-empty ("Start a new conversation? This one will be cleared.") → `reset()`; focus
to the composer. **Cap:** after 20 questions (OQ 5) the composer is replaced by an info `Alert` "This conversation is full" + [New conversation].

**Answer card (BUS-04.4):** always shows the AI badge (text + icon, `aria-label` "AI-generated answer, may be inaccurate"). For `kind: ANSWER`:
period line from `period` ("{from} – {to} · Asia/Kolkata (IST)", `formatDate`), "Data as of {dataAsOf, IST}" (`formatDateTime`), sources as
text chips (`assistantText.sourceText`: Case summary · Case trend · Cases by category and severity · Audit case list · Case history and audit
log; unknown → code), links (§3.2). A missing `period`/`dataAsOf` on an ANSWER shows "Period not stated" / "Freshness not stated" (never
hidden). `kind: DECLINED`: muted card, heading "Not answered", text from `declineReason` (`assistantText.declineText`: PERSONAL_DATA
"I can only share aggregate figures, not customer details." · ACTION "I can't change cases or start exports. Use Audit & export." + link to
`/audit` · OUT_OF_SCOPE "I can answer questions about cases, categories, severity and audit activity.") followed by the model text.
**Copy:** `navigator.clipboard.writeText(plainText)` where plainText = answer markdown + a footer "Period … (IST) · Sources … · Data as of … ·
AI-generated, may be inaccurate"; toast "Answer copied" / failure "Couldn't copy. Select the text and copy it manually."

| State (XC-03) | Shown |
|---|---|
| Loading suggestions | 4 chip skeletons; failure → chips hidden, empty state still usable (no error banner) |
| Empty (no turns) | icon + "Ask a question about your case data" + chips (click sends it at once, OQ 6) |
| Pending / streaming | pending turn: typing indicator "Assistant is answering…" (`aria-busy`); after 10 s "+ This can take up to a minute." OQ 1 adds incremental text |
| Validation | field error under the textarea (§6), [Send] stays enabled, focus to the textarea |
| Rate-limited 429 | turn error "You've asked a lot of questions. Try again in {m:ss}." live countdown from `ApiError.retryAfterSec` (default 30 s); composer [Send] disabled until 0; the deadline lives in the store so leaving the page keeps it; question restored to the draft |
| Error 5xx / network / 503 | turn error "The assistant couldn't answer (ref {correlationId})." · 503 "The assistant is unavailable right now. Try again later." + [Retry] (re-sends the same question as a new request) |
| 404 conversation | "This conversation has expired." + [Start a new conversation] (keeps the question as the new draft) |
| 400 | `errors[].message` for `question` under the textarea, else turn error with `detail` |
| 403 | `ForbiddenPage` |

### 3.2 Answer links (BUS-04.5)
`assistantLinks.ts` `toRoute(link, can)`: ANALYTICS → `/analytics?…`, AUDIT → `/audit?…`, serialised with the 05 `useReportParams` serializer
(same parameter names and Zod rules; an invalid value is dropped; an invalid `period`/dates drops the whole link). Labels are client text
("Open in Analytics", "Open in Audit & export"), never model text. `metric` only for AUDIT. Links are `<Link>`s (same tab); the transcript
survives the navigation (§5). The markdown body never produces links (§8).

## 4. Shared components and helpers introduced
| Component / helper | API | Used by |
|---|---|---|
| `AssistantPage` | page; holds the polite live region and scroll container | route |
| `MessageList` | `{turns}` → `<ol aria-label="Conversation">`; auto-scrolls to a new turn unless the user scrolled up (then "New answer ↓" button); `prefers-reduced-motion` → no smooth scroll | page |
| `Composer` | RHF + Zod (§6); `{disabled, retryAt, onSubmit, onStop, pending}`; counter from 900 chars | page |
| `AnswerCard`, `AnswerMeta` | `{answer: AssistantAnswer}` / `{period, dataAsOf, sources}` | MessageList |
| `SuggestionChips` | `{items, onPick}`; wraps; buttons | empty state |
| `SafeMarkdown` | `{markdown}` (§8) | AnswerCard |
| `lib/assistantText.ts` | `sourceText`, `declineText`, `linkText`, `askProblemText`, `copyText(answer)` | 07 |
| Types | `gen-api.mjs` += `07-ai-assistant`; `types/api/index.ts`: `paths07` + `AssistantAnswer`, `AssistantQuestion`, `AssistantSuggestion(List)`, `AssistantLink(Filters)`, `AssistantDataSource`, `AssistantAnswerKind`, `AssistantDeclineReason`, `AnswerPeriod`; shared enums keep their 05 names; `Permission` regenerated from 01 | all |
| Dependencies | `react-markdown`, `remark-gfm` (exact versions, installed in the Linux container, CLAUDE.md Windows note), loaded only in the `assistant` page chunk. `msw` already a devDependency (tests) | SafeMarkdown |

## 5. Client state
| State | Where | Why |
|---|---|---|
| Suggestions | TanStack Query `['assistant','suggestions']`, `staleTime` 10 min | server state |
| Ask | `useMutation` (no cache key; `retry: 0`; nothing invalidated: read-only) | server call, never optimistic beyond the user's own turn |
| Transcript `{ownerId, conversationId, turns[], draft, retryAt}` | **Zustand `assistantStore`, in memory, not persisted** | see below |
| Scroll position, "new answer" flag, stop controller, confirm dialog | component state | transient UI |

Why a store (justification for CLAUDE.md "Zustand only session/UI state"): in phase 1 there is **no GET for a conversation** (OQ 4), so
the transcript is session-only UI state that TanStack Query cannot refetch; component state would lose it when the user follows an answer
link to `/analytics` and comes back (BUS-04.5). If the backend adds conversation reads, the transcript moves to Query and the store keeps only
`draft`/`retryAt`. **Reset:** every 01 §7 session-end path (logout, 401 handler, cross-tab `authChannel`) calls `assistantStore.reset()`
next to `queryClient.clear()`; `AssistantPage` also resets when `me.id !== ownerId`. No `localStorage`/`sessionStorage` (questions may hold
sensitive text).

## 6. Forms and validation
| Form | Zod schema fields | Server error mapping |
|---|---|---|
| Composer | `question`: trimmed, 1–1000 chars ("Enter a question" / "Keep it under 1000 characters ({n} now)"); refine: no 10-digit or `+91` mobile number and no email address ("Remove personal data such as mobile numbers or email addresses: the assistant only answers aggregate questions.", OQ 2) | 400 `errors[field=question]` → field error; other 400 → turn error with `detail`; rest §3.1 table |

## 7. Dev mocks (MSW, phase 1 only)
### 7.1 Wiring (never in a production build)
| Piece | Rule |
|---|---|
| Switch | `VITE_ASSISTANT_MOCK=1 npm run dev` (in the Linux container). `main.tsx`: `if (import.meta.env.DEV && import.meta.env.VITE_ASSISTANT_MOCK === '1') await import('@/mocks/browser').then((m) => m.startMocks())` before render; the `DEV` constant tree-shakes it from `vite build` |
| Worker script | A `vite.config.ts` plugin with `apply: 'serve'` serves `node_modules/msw/lib/mockServiceWorker.js` at `/mockServiceWorker.js`; nothing is copied to `public/`, so the JAR never contains it |
| Scope | `setupWorker(...assistantHandlers, meAugment)`, `onUnhandledRequest: 'bypass'`: every other `/api/v1/**` call reaches the real dev backend |
| Without the flag | the page calls the real backend, which has no `/assistant` yet: suggestions 404 → `ErrorState` "The assistant isn't available on this server yet." |

### 7.2 `meAugment` (dev-only permission grant)
`GET /api/v1/me` passes through (`fetch(bypass(request))`) and, when `roles` contains `BUSINESS_ANALYST`, appends `assistant.use` to
`permissions`, mirroring the planned server grant (BUS-04.2). It never removes anything and never runs without the flag. Removed when the backend
grants the permission (OQ 7).
*Erratum (backend design, 2026-11-30):* the `/me` path is `/api/v1/auth/me`, not `/api/v1/me`.

### 7.3 Handlers and canned replies (`src/mocks/assistant/{handlers,cannedAnswers,scenarios}.ts`)
Latency: `VITE_ASSISTANT_MOCK_LATENCY_MS` (default 1200 ms, ±30 % jitter). Periods are computed from today in IST; numbers are fixed
fakes; `dataAsOf` = now − 2 min. `conversationId` = `crypto.randomUUID()` on the first question, kept in a handler-scope `Set`.

| Question matches (case-insensitive) | Reply |
|---|---|
| suggestions | 5 items: "How many cases were created in the last 7 days?" · "Which categories had the most critical cases in the last 30 days?" · "Summarise overdue cases right now" · "How did opened vs closed cases trend over the last 30 days?" · "Summarise yesterday's case activity" |
| `created` + `7 days` | ANSWER, `CASE_SUMMARY`, period last 7 days, a short summary + GFM table, link ANALYTICS `LAST_7_DAYS` |
| `categor` / `critical` | ANSWER, `CASE_DISTRIBUTION`, last 30 days, top 3 categories table, links ANALYTICS + AUDIT `metric=CRITICAL` |
| `overdue` | ANSWER, `CASE_SUMMARY` + `CASE_REPORT_LIST`, today, link AUDIT `metric=OVERDUE` |
| `trend` / `opened vs closed` | ANSWER, `CASE_TREND`, last 30 days, link ANALYTICS `LAST_30_DAYS` |
| `yesterday` | ANSWER, `CASE_SUMMARY` + `CASE_HISTORY`, yesterday, links ANALYTICS + AUDIT `YESTERDAY` |
| `name`, `phone`, `mobile`, `msisdn`, `email`, `address`, `customer details` | DECLINED `PERSONAL_DATA` |
| `close`, `assign`, `reopen`, `update`, `delete`, `export`, `download` | DECLINED `ACTION` |
| anything else | DECLINED `OUT_OF_SCOPE` |

| Scenario trigger (question starts with) | Response |
|---|---|
| `#429`, or > 10 questions in 60 s | 429 `too-many-requests`, `Retry-After: 30` |
| `#500` · `#503` | ProblemDetail 500 `internal` · 503 `dependency-unavailable` (with `correlationId`, `X-Correlation-Id`) |
| `#404` | 404 `not-found` (expired conversation) |
| `#slow` | 15 s latency (Stop, "can take up to a minute") |
| `#html` | ANSWER whose markdown contains `<script>`, `<img src=x onerror=…>`, `[x](javascript:alert(1))` and a raw URL: proves §8 |
| empty / > 1000 chars | 400 `validation`, `errors[{field:'question'}]` (server-side fallback of §6) |

## 8. Security and privacy (NFR-SEC, NFR-PRIV, BUS-04.3/04.6)
- **Model text is untrusted.** `SafeMarkdown` = `react-markdown` + `remark-gfm` with `skipHtml`, `allowedElements` = p, strong, em, ul, ol, li,
  table, thead, tbody, tr, th, td, code, pre, blockquote, h3, h4, br, hr; `unwrapDisallowed` (so `a`, `img` become plain text); no
  `rehype-raw`; no `dangerouslySetInnerHTML` anywhere in 07; text clamped to 8000 chars. Navigation only via §3.2 structured links.
- No question or answer text in URLs, `console`, error reports or web-vitals/client-event payloads (06 C1); the error toast carries only the
  correlation id. Transcript in memory only, cleared at session end (§5).
- Composer hint + §6 refine reduce PII in prompts; the server still redacts and audits (BUS-04.6, backend design).
- The UI permission check is UX only; `assistant.use` is enforced by the server (BUS-04.2). Mocks never ship (§7.1, F2 check).

## 9. Accessibility (XC-08, NFR-A11Y) and deferred tests
- One visually hidden polite live region per page announces "Sending question", "Assistant is answering", then on completion the
  plain-text answer (first 300 chars + "Full answer in the conversation") — **once, never per streamed chunk**; errors and 429 are announced
  (assertive for 429/5xx). `MessageList` itself is not live (avoids double reading). Each turn has a visually hidden `h3`
  ("Your question, 10:15" / "Assistant answer, 10:15") for heading navigation.
- Keyboard: Enter sends, Shift+Enter new line, Escape while pending = Stop; chips, Copy, links and [New conversation] are buttons/links in DOM
  order; the confirm dialog traps focus and returns it. Textarea has a visible label (sr-only "Ask a question" + placeholder), counter in
  `aria-describedby`. Badges carry text + icon. Below `md`: full-width cards, chips wrap, composer sticky at the bottom.

| Deferred test (Vitest/RTL, Playwright; to `docs/testing/test-plan.md` by F7) | Would prove | BRD |
|---|---|---|
| `assistantRoute.test.tsx` | CUSTOMER/IN001/OUT001/SUP001 → `ForbiddenPage`, no nav, no API call; BUS001/AUD001 see the page | BUS-04.2 |
| `composer.test.tsx` | empty, > 1000, mobile/email → field errors; Enter/Shift+Enter; one POST per submit; Stop aborts | BUS-04.7 |
| `answerCard.test.tsx` | period + IST, sources, freshness, AI badge always; DECLINED texts; links only with permission; copy text | BUS-04.4/04.5 |
| `safeMarkdown.test.tsx` | `#html` fixture renders no `script`/`img`/`a`, text visible | NFR-SEC |
| `assistantStates.test.tsx` | 429 countdown + disabled send; 503/500 retry; 404 restart; reset on logout | BUS-04.7 |
| e2e `assistant.spec.ts` (mock mode, BUS001) | ask a suggestion → answer → "Open in Analytics" → back keeps transcript | BUS-04.1/04.5 |

## 10. Build tasks (FE; blocked until approval) — see [`status.md`](../../slices/07-ai-assistant/status.md)
F1 contract + types · F2 dev MSW wiring + `meAugment` · F3 mock handlers · F4 route, nav, store, queries · F5 chat screen + states ·
F6 answer card, safe markdown, links, copy · F7 a11y pass, test-plan rows, traceability.

## 11. Open questions (defaults used until answered)
**Needs the user's decision at approval:**

| # | Question | Default |
|---|---|---|
| 1 | Streaming (SSE) or one JSON response (ADR 0004 OQ 2)? | JSON in phase 1 with a typing indicator; components already model a `streaming` turn state so SSE is an additive change in the backend design |
| 2 | Block questions that contain a mobile number or email address in the browser? | Yes, block with the §6 message (server redacts as well) |
| 3 | Maximum question length | 1000 characters |

**Other questions:**

| # | Question | Default |
|---|---|---|
| 4 | Server-side conversation history / list of past conversations (ADR 0004 OQ 3) | No; one in-memory conversation per session, lost on reload or sign-out |
| 5 | Questions per conversation | 20, then "conversation is full" + New conversation |
| 6 | Suggestion chip: send at once or fill the composer? | Send at once |
| 7 | Mock permission grant until the backend migration exists | `meAugment` in mock mode only (§7.2); alternative: ship the `assistant.use` migration first as a tiny backend task |
| 8 | Mocks in the demo JAR (README frozen; hand-off uses the JAR) | No: mocks only under `npm run dev`; the JAR shows the "not available yet" state |
| 9 | Nav label and icon | "AI assistant", `Sparkles`, in the Business section after "Audit & export" |
