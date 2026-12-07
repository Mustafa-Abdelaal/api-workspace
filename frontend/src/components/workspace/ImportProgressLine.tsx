import { useEffect, useRef } from 'react'
import { playEffect } from '@/lib/sakuga'

/**
 * One line in the import's scrolling progress log. It arrives already finished (the progress
 * callback runs after each step), so the silent `import-row` entrance plays once on mount:
 * an ink dash (Wanderer) or scan line and spark (Duelist) under the line. A re-render with the
 * same line never replays it, and the level, reduced-motion and rate-limit checks are `playEffect`'s.
 */
export function ImportProgressLine({ line }: { line: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    void playEffect(ref.current, 'import-row')
  }, [])
  return <span ref={ref} className="leading-relaxed">{line}</span>
}