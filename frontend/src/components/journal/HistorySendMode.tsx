import { useId } from 'react'
import { Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { HistorySendMode as Mode } from '@/lib/historySettings'

const OPTIONS: Array<{ value: Mode; label: string }> = [
  { value: 'recorded', label: 'As recorded' },
  { value: 'current', label: 'Current environment' },
]

// A title is not read for a radio button, so each sentence also sits in a visually hidden element that its
// radio is described by.
const TITLES: Record<Mode, string> = {
  recorded: 'Send repeats the request exactly as it was sent then, to the address it was sent to',
  current: "Send goes to the selected environment's address and adds the project's default headers",
}

interface HistorySendModeProps {
  mode: Mode
  onChange: (mode: Mode) => void
  /** The environment the address goes to, when one owns the host; red when it looks like production. */
  environmentName: string | null
  production: boolean
  /** How many things differ from the recording; one chip, whose hover lists them and whose click reverts them all. */
  changeCount: number
  changeDescriptions: string[]
  onRevertAll: () => void
}

const LISTED = 8

/** The one thin row above a History tab's request: where Send goes (the recorded address, or the current
 *  environment's), the environment it lands in, and, when anything differs from the recording, one chip that
 *  counts the differences. The text lives in tooltips; native radio buttons, so the arrow keys move the choice. */
export function HistorySendMode({ mode, onChange, environmentName, production, changeCount, changeDescriptions, onRevertAll }: HistorySendModeProps) {
  const name = useId()
  const listed = changeDescriptions.slice(0, LISTED)
  const more = changeDescriptions.length - listed.length
  const summary = [...listed, ...(more > 0 ? [`and ${more} more`] : [])].join('\n')
  return (
    <div className="shrink-0 h-8 flex items-center gap-2 px-3 border-b border-border/50 bg-background min-w-0">
      <div role="radiogroup" aria-label="Send to" className="flex items-center gap-1">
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
      {environmentName !== null && (
        <span
          className={cn('shrink-0 text-xs font-medium', production ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground')}
          title={`Send goes to the ${environmentName} environment`}
        >
          {environmentName}
          <span className="sr-only"> environment</span>
        </span>
      )}
      {changeCount > 0 && (
        <button
          type="button"
          onClick={onRevertAll}
          aria-label={`${changeCount} ${changeCount === 1 ? 'change' : 'changes'} from the recording. Revert all`}
          title={summary}
          className="ml-auto shrink-0 inline-flex items-center gap-1 h-5 px-1.5 rounded border border-amber-700/40 bg-background font-mono text-[10px] text-amber-800 hover:bg-muted dark:border-amber-400/40 dark:text-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Undo2 size={10} aria-hidden="true" />
          {changeCount}
        </button>
      )}
    </div>
  )
}
