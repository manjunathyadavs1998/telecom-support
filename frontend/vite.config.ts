/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

// Dev only (frontend.md §9): the browser talks to Vite on :5173, which proxies /api to the backend (same origin, no CORS).
// Slice 02 (02-customer/frontend.md §7): /mock-gateway (the dev payment page) is proxied too; run the backend with
// return-url-base=http://localhost:5173 so the gateway returns to Vite.
const apiTarget = process.env.VITE_API_TARGET ?? 'http://localhost:8080'

/**
 * 07-ai-assistant/frontend.md §7.1: serves MSW's worker script at /mockServiceWorker.js on the dev server only
 * (`apply: 'serve'`). Nothing is copied to public/, so `vite build` (and the JAR) never contains it.
 */
function mswWorkerDevOnly(): Plugin {
  const workerPath = fileURLToPath(new URL('./node_modules/msw/lib/mockServiceWorker.js', import.meta.url))
  return {
    name: 'msw-worker-dev-only',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/mockServiceWorker.js', (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript')
        res.setHeader('Cache-Control', 'no-store')
        res.end(readFileSync(workerPath))
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), mswWorkerDevOnly()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
      '/mock-gateway': { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
