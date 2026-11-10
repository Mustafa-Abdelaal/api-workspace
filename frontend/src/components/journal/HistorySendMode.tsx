import { useId } from 'react'
import { cn } from '@/lib/utils'
import type { HistorySendMode as Mode } from '@/lib/historySettings'

const OPTIONS: Array<{ value: Mode; label: string }> = [
  { value: 'recorded', label: 'As recorded' },
  { value: 'current', label: 'Use current settings' },
]

// The line under the address bar (HistorySendTarget) already says what Send goes out with, so the choice carries
// only a short tooltip rather than a second sentence beside it. A title is not read for a radio button, so the
// same sentence also sits in a visually hidden element that each radio is described by.
const TITLES: Record<Mode, string> = {
  recorded: 'Send repeats the request exactly as it was sent then',
  current: "Send uses the selected environment's address, your login's authentication and the project's default headers instead",
}

/** The two-way choice above a History tab's Send: send the request exactly as recorded (the default), or swap
 *  in today's settings. Native radio buttons, so the arrow keys move the choice and the focus stays on it. */
export function HistorySendMode({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const name = useId()
  return (
    <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-b border-border/50 bg-background">
      <span id={`${name}-label`} className="text-[11px] font-medium text-foreground">Send with</span>
      <div role="radiogroup" aria-labelledby={`${name}-label`} className="flex items-center gap-1">
        {OPTIONS.map((option) => (
          <span key={`${option.value}-hint`} id={`${name}-${option.value}-hint`} className="sr-only">
            {TITLES[option.value]}
          </span>
        ))}
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            title={TITLES[option.value]}
            className={cn(
              'relative inline-flex items-center h-6 px-2 rounded text-xs font-medium cursor-pointer transition-colors',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
              mode === option.value
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={mode === option.value}
              onChange={() => onChange(option.value)}
              aria-describedby={`${name}-${option.value}-hint`}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  )
}
