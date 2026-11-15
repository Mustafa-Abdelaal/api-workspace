import { useCallback, useEffect, useState } from 'react'
import { spawnTumbleweed, subscribeTumbleweeds, type Tumbleweed } from '@/lib/tumbleweeds'

const STRAY_MIN_MS = 10_000
const STRAY_MAX_MS = 20_000

/**
 * The tumbleweeds rolling across this desert (LOGIN-STAGE-MOTION slice e): those spawned from the
 * console with `postboyTumbleweed()`, plus a stray every 10 to 20 seconds that plays the whistle
 * too (owner, 2026-11-14). No strays while the tab is hidden or with `motion` off (reduced
 * motion); the console call still works then. `remove` drops one that has rolled off screen.
 */
export function useTumbleweeds(motion: boolean): { weeds: Tumbleweed[]; remove: (id: number) => void } {
  const [weeds, setWeeds] = useState<Tumbleweed[]>([])

  useEffect(() => subscribeTumbleweeds((weed) => setWeeds((list) => [...list, weed])), [])

  useEffect(() => {
    if (!motion) return
    let timer: number | undefined
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          if (!document.hidden) spawnTumbleweed()
          schedule()
        },
        STRAY_MIN_MS + Math.random() * (STRAY_MAX_MS - STRAY_MIN_MS),
      )
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [motion])

  const remove = useCallback((id: number) => setWeeds((list) => list.filter((weed) => weed.id !== id)), [])

  return { weeds, remove }
}
