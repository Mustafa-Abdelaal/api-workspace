import { useEffect, useRef, type RefObject } from 'react'
import type { StagePointer } from '@/lib/sceneLoop'

/**
 * The pointer's latest position over the login stage, in viewport px (null when it leaves the
 * page or `enabled` is false). A ref, not state: the scene loop reads it every frame, so a
 * pointer move never re-renders the stage.
 */
export function useStagePointer(enabled: boolean): RefObject<StagePointer> {
  const pointer = useRef<StagePointer>(null)

  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY }
    }
    const onLeave = () => {
      pointer.current = null
    }
    window.addEventListener('pointermove', onMove)
    root.addEventListener('pointerleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerleave', onLeave)
      pointer.current = null
    }
  }, [enabled])

  return pointer
}
