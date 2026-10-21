import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { REDACTED_HEADER_VALUE } from '@/lib/headerDedupe'

interface ThreadVariableChipProps {
  name: string
  value: string
  /** A credential (`isSecretThreadVariable`): shown masked, with a reveal button for this value
   *  only (UX-workflow-secrets-in-run-history). */
  secret: boolean
  /** Saved as the runner's own override rather than the shared variable (WF-ANY-01). */
  personal?: boolean
}

/** One `name=value` entry of a run's Shared Thread Variables — live in the Run view and in History. */
export function ThreadVariableChip({ name, value, secret, personal = false }: ThreadVariableChipProps) {
  const [revealed, setRevealed] = useState(false)
  // A value History already stores as `[redacted]` has nothing left to reveal.
  const canReveal = secret && value !== REDACTED_HEADER_VALUE
  const masked = canReveal && !revealed
  const title = masked
    ? 'Hidden: this value is used as a credential'
    : personal
      ? `${value} (saved as your personal value)`
      : value

  return (
    <span className="inline-flex h-6 items-center rounded-sm bg-muted/20 pl-1.5 text-[10px] font-mono text-foreground/90">
      <span className={canReveal ? '' : 'pr-1.5'} title={title}>
        {name}={masked ? '••••••••' : value}
        {personal && <span className="ml-1 font-sans text-muted-foreground">personal</span>}
      </span>
      {canReveal && (
        <button
          type="button"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setRevealed((current) => !current)}
          aria-label={revealed ? `Hide ${name}` : `Show ${name}`}
        >
          {revealed ? <EyeOff size={11} aria-hidden="true" /> : <Eye size={11} aria-hidden="true" />}
        </button>
      )}
    </span>
  )
}
