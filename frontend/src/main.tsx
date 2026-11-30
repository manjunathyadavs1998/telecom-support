import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { AppProviders } from '@/app/AppProviders'
import { createAppRouter, registerRouter } from '@/app/router'
// Self-hosted fonts (ui-refresh U1, OQ 3): no external CDN.
import '@fontsource-variable/inter/index.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@/styles/globals.css'

const root = document.getElementById('root')
if (!root) throw new Error('#root element missing from index.html')

/**
 * 07-ai-assistant/frontend.md §7.1: in `VITE_ASSISTANT_MOCK=1 npm run dev` only, start the assistant mocks before the first
 * request. `import.meta.env.DEV` is a build-time constant, so `vite build` tree-shakes the import and the mocks never ship.
 */
async function startDevMocks(): Promise<void> {
  if (import.meta.env.DEV && import.meta.env.VITE_ASSISTANT_MOCK === '1') {
    const { startMocks } = await import('@/mocks/browser')
    await startMocks()
  }
}

function render(target: HTMLElement): void {
  const router = createAppRouter()
  registerRouter(router)

  createRoot(target).render(
    <StrictMode>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>,
  )
}

void startDevMocks().finally(() => render(root))
