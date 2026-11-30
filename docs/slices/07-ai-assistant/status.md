# Slice 07-ai-assistant — status

**Order (user decision 2026-11-30):** frontend first against a draft contract served by MSW mocks; the backend design (Spring AI + MCP,
ADR 0004 Proposed) follows and owns `openapi.yaml`.

| Gate | Backend | Frontend |
|---|---|---|
| Design | ☐ `docs/design/07-ai-assistant/backend.md` — not started (after FE) | ☑ `docs/design/07-ai-assistant/frontend.md` + draft `openapi.yaml` — **Approved** 2026-11-30 (branch `design/07-ai-assistant`) |
| Approved by user | ☐ | ☑ 2026-11-30 (OQs on defaults), PR #39 merged |
| Tasks planned | ☐ | ☑ F1–F7 drafted below (confirm at approval) |
| Built | ☐ branch `slice/07-ai-assistant-be` | ◐ branch `slice/07-ai-assistant-fe` — F1–F6 built, F7 docs done; manual mock-mode checks pending |
| Checks green | ☐ | ☑ typecheck, lint, build, gen:api:check; `test`: no new failures vs `main` (pre-existing flaky AppShell/auth/RequirePermission/navConfig tests) |
| Review clean (no open High) | ☐ `review.md` | ☑ `review-frontend.md`: 0 High; M1–M2 fixed; 7 of 9 Low fixed, #4 accepted, #10 = design erratum |
| PR | ☐ #… | ☐ #… |
| Merged (by user) | ☐ | ☐ |

## Tasks — backend
Planned after the backend design (permission migration + grant, `assistant` module, Spring AI tools over slice 05 services, audit, rate limit).

## Tasks — frontend (refs are `frontend.md` sections)
Paths under `frontend/` (`src/…`). **Tests are deferred** (CLAUDE.md): each task is done when `bash scripts/check-frontend.sh typecheck lint
build gen:api:check` is green (in the Linux container) and its named manual check passes in `VITE_ASSISTANT_MOCK=1 npm run dev` as the named user.

| # | Task | Files (≤ ~5) | Design ref | BRD IDs | Done when | ☐/☑ |
|---|---|---|---|---|---|---|
| F1 | Contract + generated types | `scripts/gen-api.mjs` (+ 07 spec), `src/types/api/07-ai-assistant.ts` (gen), `src/types/api/01-foundation.ts` (regen, `assistant.use`), `src/types/api/index.ts` | §4 Types, header | BUS-04.1, BUS-04.4 | `gen:api:check` + typecheck green; `Permission` includes `assistant.use`; `AssistantAnswer` exported from `@/types/api` | ☑ (typecheck, lint, build, gen:api:check green in the container) |
| F2 | Dev-only MSW wiring + `meAugment` | `vite.config.ts` (serve-only worker plugin), `src/main.tsx`, `src/mocks/browser.ts`, `src/mocks/meAugment.ts`, `src/vite-env.d.ts` (`VITE_ASSISTANT_MOCK*`) | §7.1, §7.2 | BUS-04.2 | in mock mode BUS001's `/me` lists `assistant.use`, OUT001's does not; other API calls hit the backend; `npm run build` → `dist/` has no `mockServiceWorker.js` and `grep -r "meAugment\|setupWorker" dist/` finds nothing | ☑ (typecheck, lint, build, gen:api:check green in the container) |
| F3 | Mock handlers + canned replies + scenarios | `src/mocks/assistant/{handlers,cannedAnswers,scenarios}.ts`, `src/mocks/browser.ts` | §7.3 | BUS-04.1, BUS-04.3–04.5, BUS-04.7 | from the dev page console, `fetch('/api/v1/assistant/suggestions')` returns 5 items; POST of each §7.3 row returns its kind/sources/period; `#429` → 429 + `Retry-After: 30`; `#503`/`#500`/`#404`/1001 chars → the listed ProblemDetail | ☑ (typecheck, lint, build, gen:api:check green in the container) |
| F4 | Route, nav, store, queries | `src/permissions/navConfig.ts` (+ `slice: '07'`), `src/app/pageRegistry.ts`, `src/stores/assistantStore.ts`, `src/features/assistant/queries.ts`, session-end reset hook (01 logout/401/cross-tab) | §2, §2.1, §5 | BUS-04.2, XC-01/02 | BUS001, AUD001: nav "AI assistant" in Business and a page shell; CUSTOMER, IN001, OUT001, SUP001: no nav entry and `/assistant` → `ForbiddenPage` with no `/assistant` request; logout empties the store | ☑ (typecheck, lint, build, gen:api:check green in the container) |
| F5 | Chat screen: list, composer, suggestions, states | `src/features/assistant/{AssistantPage,MessageList,Composer,SuggestionChips}.tsx`, `src/lib/assistantText.ts` | §3.1, §6 | BUS-04.1, BUS-04.7 | as BUS001: chip sends and answers; Enter/Shift+Enter; empty/over-length/mobile number → field errors; Stop during `#slow`; `#429` countdown disables Send then re-enables; `#503` Retry; `#404` restart; New conversation clears; without the mock flag → "not available yet" | ☑ (typecheck, lint, build, gen:api:check green in the container) |
| F6 | Answer card, safe markdown, links, copy | `src/features/assistant/{AnswerCard,AnswerMeta,SafeMarkdown}.tsx`, `src/features/assistant/assistantLinks.ts`, `package.json` (`react-markdown`, `remark-gfm` exact) | §3.1 answer card, §3.2, §8 | BUS-04.3–04.5, NFR-SEC | every ANSWER shows period + "Asia/Kolkata (IST)", sources, "Data as of", AI badge; DECLINED texts; "Open in Analytics" lands on `/analytics` with the echoed period and back keeps the transcript; `#html` renders no `script`/`img`/`a` element (DevTools); Copy puts answer + footer on the clipboard; `grep -r dangerouslySetInnerHTML src/features/assistant` empty | ☑ (react-markdown 10.1.0 + remark-gfm 4.0.1 exact; checks green) |
| F7 | A11y pass, test plan, traceability | `src/features/assistant/AssistantPage.tsx` (live region, headings), `docs/testing/test-plan.md` (07 rows from §9), `docs/requirements/traceability.md` (FE Built), this file | §9 | BUS-04.7, XC-08, NFR-A11Y | keyboard-only run (Tab order, Escape stops, focus after send/new conversation); NVDA/VoiceOver announces the completed answer once; 360 px layout usable; checks green | ◐ test-plan §3.7 + traceability done; keyboard / screen-reader / 360 px run pending (needs the app running in mock mode) |

## Handoff (rewrite after every task, ≤ 5 lines)
- Done: F1–F6 built and F7 docs (test-plan §3.7, traceability `Built (FE, mocks)`); container checks green; `dist/` has no mock code.
- Next: reviewer pass (`review-frontend.md`), then PR. Manual mock-mode run (`VITE_ASSISTANT_MOCK=1 npm run dev`, as BUS001 / OUT001) for F4–F7 checks.
- Known: the existing suite has flaky failures that also occur on `main`; not caused by slice 07.
