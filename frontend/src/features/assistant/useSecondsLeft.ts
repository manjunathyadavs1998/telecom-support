import { useEffect, useState } from 'react'

/** Whole seconds left until `retryAt` (the 429 deadline, epoch ms), ticking each second; 0 when over (07 frontend.md §3.1). */
export function useSecondsLeft(retryAt: number | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (retryAt === null || retryAt <= Date.now()) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])
  return retryAt === null ? 0 : Math.max(0, Math.ceil((retryAt - now) / 1000))
}
