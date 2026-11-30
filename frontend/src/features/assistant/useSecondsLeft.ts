import { useEffect, useState } from 'react'

function secondsUntil(retryAt: number | null): number {
  return retryAt === null ? 0 : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
}

/**
 * Whole seconds left until `retryAt` (the 429 deadline, epoch ms); 0 when over (07 frontend.md §3.1). Correct from the first
 * render after a new deadline, and the timer stops at 0 (review M2).
 */
export function useSecondsLeft(retryAt: number | null): number {
  const [left, setLeft] = useState(() => secondsUntil(retryAt))
  const [seenRetryAt, setSeenRetryAt] = useState(retryAt)
  if (seenRetryAt !== retryAt) {
    setSeenRetryAt(retryAt)
    setLeft(secondsUntil(retryAt))
  }

  useEffect(() => {
    if (secondsUntil(retryAt) === 0) return
    const timer = window.setInterval(() => {
      const next = secondsUntil(retryAt)
      setLeft(next)
      if (next === 0) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])

  return left
}
