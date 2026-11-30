/// <reference types="vite/client" />

// 07-ai-assistant/frontend.md §7.1: dev-only switches for the assistant mocks (never read by a production build).
interface ImportMetaEnv {
  /** '1' starts the MSW worker with the assistant handlers and `meAugment` (`VITE_ASSISTANT_MOCK=1 npm run dev`). */
  readonly VITE_ASSISTANT_MOCK?: string
  /** Base mock latency in ms (default 1200, ±30 % jitter). */
  readonly VITE_ASSISTANT_MOCK_LATENCY_MS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
