import { useEffect, useState } from 'react'
import { getClockOverride, subscribeClockOverride } from '@/lib/postboyClock'
import { currentLocalHour } from '@/lib/wandererClock'

const TICK_MS = 30_000

function effectiveHour(): number {
  return getClockOverride() ?? currentLocalHour()
}

/**
 * The current effective hour-of-day (0–24) driving the Wanderer login backdrop — the real
 * local clock, or the `window.postboyClock` debug override when one is set (ADR-023 §3.2).
 * Shared by BrandDisc and WandererBackdrop so the disc position and sky gradient never drift
 * out of sync with each other.
 */
export function useWandererHour(): number {
  const [hour, setHour] = useState(effectiveHour)

  useEffect(() => {
    const recompute = () => setHour(effectiveHour())
    const unsubscribe = subscribeClockOverride(recompute)
    const interval = window.setInterval(recompute, TICK_MS)
    return () => {
      unsubscribe()
      window.clearInterval(interval)
    }
  }, [])

  return hour
}
