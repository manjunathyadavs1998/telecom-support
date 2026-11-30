import { setupWorker } from 'msw/browser'
import { assistantHandlers } from './assistant/handlers'
import { meAugment } from './meAugment'

/**
 * 07-ai-assistant/frontend.md §7.1: starts the dev-only MSW worker. Only the assistant endpoints and `/me` are handled;
 * every other request (`onUnhandledFrame: 'bypass'`) reaches the real dev backend. `main.tsx` imports this module only when
 * `import.meta.env.DEV && VITE_ASSISTANT_MOCK === '1'`, so `vite build` drops it.
 */
export async function startMocks(): Promise<void> {
  const worker = setupWorker(...assistantHandlers, meAugment)
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true, serviceWorker: { url: '/mockServiceWorker.js' } })
}
