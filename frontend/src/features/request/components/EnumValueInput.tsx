import { useEffect, useRef, useState } from 'react'
import { ListChecks } from 'lucide-react'
import { cn } from '@/lib/utils'
import { enumValueLabel } from '@/lib/enumValue'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { VariableInput } from '@/features/request/components/VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

/** The extra entry that turns the select into a text input; never one of a field's values. */
const CUSTOM = '\u0000custom'

interface EnumValueInputProps {
  value: string
  onChange: (value: string) => void
  /** The field's allowed values, in the contract's order. */
  allowed: string[]
  /** One label or null per allowed value; a labelled option reads `2 — Paid`. */
  labels?: (string | null)[] | null
  suggestions: VariableSuggestion[]
  /** The value cell's accessible name, the same in both modes ("Row value of status"). */
  label: string
  /** The row's name, for the button that goes back to the list. */
  name: string
  'aria-describedby'?: string
  /** A sample from the contract (ADR 038 §4) reads muted until someone picks or types a value. */
  sample?: boolean
}

/**
 * The value cell of an enum field: a select of its allowed values, plus **Variable or custom
 * value…**, which turns the cell into the usual text input (`{{` autocomplete included). A value
 * that isn't one of the allowed values opens as a custom value; the row warns about it below and
 * still sends it, so a `{{variable}}` from an earlier step and a deliberate wrong value both work.
 */
export function EnumValueInput({ value, onChange, allowed, labels = null, suggestions, label, name, 'aria-describedby': describedBy, sample = false }: EnumValueInputProps) {
  const [chosenCustom, setChosenCustom] = useState(false)
  const custom = chosenCustom || (value !== '' && !allowed.includes(value))
  const inputRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // Where focus goes after a switch: the control that replaced the one the user just used.
  const focusNext = useRef<'input' | 'select' | null>(null)

  useEffect(() => {
    const target = focusNext.current
    if (!target) return
    focusNext.current = null
    // After the select's own close handling, which would return focus to a trigger now gone.
    const timer = setTimeout(() => (target === 'input' ? inputRef.current : triggerRef.current)?.focus(), 0)
    return () => clearTimeout(timer)
  }, [custom])

  if (custom) {
    return (
      <div className="flex items-center gap-1 min-w-0">
        <VariableInput
          ref={inputRef}
          value={value}
          // Once typing, the cell stays a text input whatever the value becomes (clearing it, or an
          // allowed value), so it never swaps out under the cursor; the list button goes back.
          onChange={(next) => {
            setChosenCustom(true)
            onChange(next)
          }}
          suggestions={suggestions}
          placeholder="value or {{variable}}"
          className={cn(
            'h-7 flex-1 min-w-0 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring',
            sample && 'text-muted-foreground',
          )}
          aria-label={label}
          aria-describedby={describedBy}
          chips
        />
        <button
          type="button"
          onClick={() => {
            focusNext.current = 'select'
            setChosenCustom(false)
            if (!allowed.includes(value)) onChange('')
          }}
          className="h-7 w-7 shrink-0 flex items-center justify-center rounded text-muted-foreground hover:text-foreground transition-colors"
          aria-label={`Pick an allowed value for ${name}`}
          title="Pick an allowed value"
        >
          <ListChecks size={12} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <Select
      value={value === '' ? null : value}
      onValueChange={(next) => {
        if (next === CUSTOM) {
          focusNext.current = 'input'
          setChosenCustom(true)
        } else if (typeof next === 'string') {
          onChange(next)
        }
      }}
    >
      <SelectTrigger
        ref={triggerRef}
        size="sm"
        className={cn('h-7 w-full min-w-0 text-xs', sample && 'text-muted-foreground')}
        aria-label={label}
        aria-describedby={describedBy}
      >
        <SelectValue placeholder="Pick a value" />
      </SelectTrigger>
      <SelectContent>
        {allowed.map((option) => (
          <SelectItem key={option} value={option} className="text-xs font-mono">
            {enumValueLabel(option, allowed, labels)}
          </SelectItem>
        ))}
        <SelectSeparator />
        <SelectItem value={CUSTOM} className="text-xs">
          Variable or custom value…
        </SelectItem>
      </SelectContent>
    </Select>
  )
}
