# ADR 0004 — Spring AI + MCP for the Business AI assistant (BUS-04)

- Status: Proposed · Date: 2026-11-30

## Context
BUS-04 adds a chat assistant for the Business team over aggregate case, category/severity and audit data. The user
asked for the UI first (mocked replies) and then a real backend with Spring AI and MCP. The monolith (ADR 0001),
JDBC-only data access (ADR 0002) and server-side RBAC (ADR 0003) still apply.

## Decision (proposed; confirmed in the slice 07 backend design)
- **Phase 1 (UI):** the chat screen calls the planned `/api/v1/assistant/**` contract; in dev it is served by MSW mocks.
  No backend code.
- **Phase 2 (backend):** Spring AI `ChatClient` inside the monolith, behind an `AssistantModel` port so the LLM provider
  can be swapped (an in-memory adapter for dev/test, marked `@InMemoryAdapter`).
- The assistant's tools are **read-only wrappers over the existing slice 05 analytics/audit services**, which run as
  the calling user so the existing `@PreAuthorize` and scope checks apply. They are exposed to the model as Spring AI tools and,
  optionally, from an MCP server endpoint for external MCP clients (same tools, same permission).
- No tool returns customer-identifying fields. Each tool call is audited (XC-06).

## Open questions (for the backend design)
1. LLM provider and hosting (Anthropic Claude via API, Azure/Bedrock, or self-hosted) and data-residency approval.
2. Streaming transport (SSE vs. a single JSON response).
3. Whether conversations are persisted server-side, and for how long.
4. Whether the MCP server endpoint is in scope or tools stay internal.

## Consequences
- New dependency (Spring AI) and an external model call: cost, latency, rate limits and prompt-injection risk must be designed for.
- Reusing slice 05 services keeps the numbers the assistant reports consistent with the dashboards.
