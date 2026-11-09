import { useEffect, useRef } from 'react'
import { Undo2 } from 'lucide-react'
import { changeLineKey, changeLineText, type RequestChangeLine } from '@/lib/requestChanges'

/** Presentational list of the change lines a History "Load into Run" produced, or a History tab's What
 *  changed. No store, no state. With `onUndo`, every line gets an **Undo** that hands the line back.
 *  `label` is the list's accessible name. */
export function RequestChangeList({
  lines,
  label = 'What changed',
  onUndo,
}: {
  lines: RequestChangeLine[]
  label?: string
  onUndo?: (line: RequestChangeLine) => void
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  // Pressing Undo removes the focused button, so focus moves on to the line that takes its place.
  const focusAt = useRef<number | null>(null)
  useEffect(() => {
    if (focusAt.current === null) return
    const target = buttons.current[Math.min(focusAt.current, lines.length - 1)]
    focusAt.current = null
    target?.focus()
  }, [lines])

  if (!onUndo) {
    return (
      <ul aria-label={label} className="list-disc list-inside text-xs text-muted-foreground sm:text-sm">
        {lines.map((line) => (
          <li key={changeLineKey(line)}>{changeLineText(line)}</li>
        ))}
      </ul>
    )
  }
  return (
    <ul aria-label={label} className="text-xs text-muted-foreground">
      {lines.map((line, position) => (
        <li key={changeLineKey(line)} className="flex items-center gap-2 min-h-6">
          <span className="min-w-0 break-words">{changeLineText(line)}</span>
          <button
            type="button"
            ref={(el) => { buttons.current[position] = el }}
            className="shrink-0 inline-flex items-center gap-1 h-6 px-1.5 rounded text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
            onClick={() => { focusAt.current = position; onUndo(line) }}
            aria-label={`Undo: ${changeLineText(line)}`}
            title="Put the recorded value back"
          >
            <Undo2 size={11} />
            Undo
          </button>
        </li>
      ))}
    </ul>
  )
}
