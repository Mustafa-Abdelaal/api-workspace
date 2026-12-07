import { useEffect, useRef, type RefObject } from 'react'
import { useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'

/**
 * Plays the power-up effect at `anchorRef` whenever the anime effects level changes to a non-Off
 * level after mount — from Off, or from another non-Off level as a preview of the new level —
 * whichever control did it (menu, header button, Search everywhere, Profile page). The first
 * render is skipped, so a page that opens with effects already on stays quiet.
 */
export function usePowerUpEffect(anchorRef: RefObject<Element | null>) {
  const level = useUIStore((s) => s.animeLevel)
  const previousLevel = useRef(level)

  useEffect(() => {
    const was = previousLevel.current
    previousLevel.current = level
    if (was !== level && level !== 'off') void playEffect(anchorRef.current, 'fx-power-up')
  }, [level, anchorRef])
}
