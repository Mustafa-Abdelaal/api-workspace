import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { VariableInput } from './VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

/** Matches `SharedSecretField`: a value is a literal secret unless it is a lone `{{variable}}`. */
const VARIABLE_ONLY_RE = /^\s*\{\{[^{}]+\}\}\s*$/

interface TabSecretFieldProps {
  value: string
  onChange: (value: string) => void
  suggestions: VariableSuggestion[]
  /** Accessible name of the field and subject of the eye button: `Bearer token` / `Basic auth password`. */
  label: string
  placeholder?: string
  className?: string
}

/**
 * A token or password that belongs to this tab only and is never saved (the quick request's Auth, a History
 * tab's own token): a literal shows as dots, while typing too, until its eye button shows it. A lone
 * `{{variable}}` is shown as typed. The counterpart of `SharedSecretField`, which edits a value saved on the
 * endpoint and so also offers to move it into a variable of the user's own.
 */
export function TabSecretField({ value, onChange, suggestions, label, placeholder, className }: TabSecretFieldProps) {
  const [revealed, setRevealed] = useState(false)
  const literal = value.trim() !== '' && !VARIABLE_ONLY_RE.test(value)
  return (
    <span className="flex items-center gap-1 min-w-0">
      <VariableInput
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        suggestions={suggestions}
        aria-label={label}
        concealed={literal && !revealed}
      />
      {literal && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setRevealed((shown) => !shown)}
          aria-label={`${revealed ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
        >
          {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
        </Button>
      )}
    </span>
  )
}
