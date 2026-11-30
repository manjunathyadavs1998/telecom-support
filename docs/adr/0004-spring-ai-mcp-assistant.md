# ADR 0004 — Spring AI + MCP for the Business AI assistant (BUS-04)

- Status: Accepted · Date: 2026-11-30 (rev 2: decisions recorded with `docs/design/07-ai-assistant/backend.md`, approved by user 2026-11-30)

## Context
BUS-04 adds a chat assistant for the Business team over aggregate case, category/severity and audit data. The user
asked for the UI first (mocked replies) and then a real backend with Spring AI and MCP. The monolith (ADR 0001),
JDBC-only data access (ADR 0002) and server-side RBAC (ADR 0003) still apply.

## Decision
- **Phase 1 (UI, done):** the chat screen calls the `/api/v1/assistant/**` contract; in dev it is served by MSW mocks.
- **Phase 2 (backend):** Spring AI `ChatClient` inside the monolith, behind an `AssistantModel` port so the LLM provider
  can be swapped (an in-memory `MockAssistantModel` for dev/test, marked `@InMemoryAdapter`).
- The assistant's tools are **read-only wrappers over the existing slice 05 analytics/audit services**, which run as
  the calling user so the existing permission and scope checks apply. They are exposed to the model as Spring AI tools and,
  optionally, from an MCP server endpoint (same tools, same permission).
- No tool returns customer-identifying fields. Every question is audited (`ASSISTANT_QUESTION`), every MCP tool call too (XC-06).

### Decisions taken by the user on 2026-11-30 (detailed in backend.md)
| # | Question (rev 1 OQ) | Decision |
|---|---|---|
| 1 | LLM provider | **Claude via the Anthropic API**, model id configurable, default `claude-sonnet-5-5` (`claude-opus-5-5`, `claude-haiku-5-5` allowed). Behind `app.assistant.enabled` (default false); key from `ANTHROPIC_API_KEY` (secret store). Without flag or key the app starts and the assistant endpoints return 503 |
| 2 | Streaming | **SSE** on `POST /api/v1/assistant/messages` (`Accept: text/event-stream`; events `meta`, `progress`, `delta`, `done`, `error`); JSON fallback on the same endpoint |
| 3 | Conversations | **Short-lived MySQL storage** (V13), owner-scoped, question + final answer only, purged after 4 h idle / 12 h age, no history list |
| 4 | MCP | **Yes, behind `app.assistant.mcp.enabled`** (default false): Spring AI MCP server, stateless streamable HTTP at `/api/v1/mcp` |

Version: **Spring AI 1.1.8** — the newest 1.x, built on Spring Boot 3.5.15 (verified on Maven Central 2026-11-30); Spring AI 2.x
requires Boot 4. Only `spring-ai-anthropic` + `spring-ai-client-chat` (no model starter) so no autoconfiguration needs a key; the
beans are created by our own conditional configuration.

## Open questions (remaining; defaults in backend.md §11)
1. Spring AI 1.1.8 lacks `effort`, sends `temperature 0.8` by default (rejected by current Claude models, so it is overridden) and has
   an unverified thinking-block round trip in tool loops → a build spike decides; fallback is the official `anthropic-java` SDK
   behind the same port.
2. Data-processing approval for sending questions and aggregates to Anthropic (BRD §12) before enabling outside dev.
3. External-client auth for MCP (session cookies + CSRF do not fit Claude Desktop/Code): personal access tokens or OAuth 2.1 (07b).

## Consequences
- New dependency (Spring AI 1.1.x) and an external model call: cost, latency and rate limits are bounded per user and per day;
  prompt injection is contained because no tool can write and links are built by the server.
- Reusing slice 05 services keeps the numbers the assistant reports consistent with the dashboards.
- Moving to Spring Boot 4 later also means moving to Spring AI 2.x.
