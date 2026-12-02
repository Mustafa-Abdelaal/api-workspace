import { useEffect, useEffectEvent } from 'react'
import { isEditableTarget } from '@/lib/isEditableTarget'

/** Longest gap between the two Shift taps, and the longest a single tap may be held. */
export const DOUBLE_SHIFT_WINDOW_MS = 400

/** Calls `onDoubleShift` when Shift is tapped twice in a row (PhpStorm's Search Everywhere,
 *  SEARCH-01). A tap is a Shift press and release with no other key in between, held no longer
 *  than `DOUBLE_SHIFT_WINDOW_MS`; the second tap must start within that window of the first's
 *  release. Never fires while focus is in a text field or editable region, where Shift is how
 *  capitals are typed — so typing "AB" quickly can't open search — nor while a dialog is open,
 *  and a click between the taps (Shift+click to extend a selection) starts over. */
export function useDoubleShift(onDoubleShift: () => void) {
  const fire = useEffectEvent(onDoubleShift)
  useEffect(() => {
    let shiftDownAt: number | null = null
    let lastTapAt: number | null = null

    function reset() {
      shiftDownAt = null
      lastTapAt = null
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Shift' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) {
        reset()
        return
      }
      shiftDownAt = Date.now()
      // Too long since the first tap: this press starts over as a first tap.
      if (lastTapAt !== null && shiftDownAt - lastTapAt > DOUBLE_SHIFT_WINDOW_MS) lastTapAt = null
    }

    function handleKeyUp(e: KeyboardEvent) {
      if (e.key !== 'Shift' || shiftDownAt === null) return
      const now = Date.now()
      const wasTap = now - shiftDownAt <= DOUBLE_SHIFT_WINDOW_MS
      shiftDownAt = null
      if (!wasTap) {
        lastTapAt = null
        return
      }
      if (lastTapAt !== null) {
        lastTapAt = null
        if (!document.querySelector('[role="dialog"], [role="alertdialog"]')) fire()
        return
      }
      lastTapAt = now
    }

    // Capture phase: React handles keydown at its root container, so a row that
    // stops propagation (Shift+arrow selection) would otherwise hide the arrow from
    // this document listener and each chord would look like a bare Shift tap.
    document.addEventListener('keydown', handleKeyDown, true)
    document.addEventListener('keyup', handleKeyUp, true)
    document.addEventListener('pointerdown', reset)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('keyup', handleKeyUp, true)
      document.removeEventListener('pointerdown', reset)
    }
  }, [])
}
