import { useState } from 'react'
import { Eye, EyeOff, AlertTriangle, Lock, LockOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { VariableInput } from '@/features/request/components/VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

// Row pieces shared by the panel's tabs and the environment's variable list.

/** Name cell of a variable row: 2 parts of the row's free width, never below 128 px (today's width). */
export const VARIABLE_NAME_CELL = 'flex-[2] min-w-32'
/** Value cell of a variable row: 3 parts of the row's free width; shrinks like before when space is short. */
export const VARIABLE_VALUE_CELL = 'flex-[3] min-w-0'

// ── Reveal-gated value display for restricted (read-only) roles ─────────────
// Mirrors the Authorization-header mask/reveal pattern in HeadersEditor.tsx.

export function MaskedVariableValue({ value }: { value: string }) {
  const [revealed, setRevealed] = useState(false)
  const masked = value ? '•'.repeat(Math.min(value.length, 24)) : ''

  return (
    <span className={`${VARIABLE_VALUE_CELL} h-7 flex items-center gap-1 font-mono text-xs text-muted-foreground`}>
      <span className="truncate" title={revealed ? value : 'Click to reveal'}>
        {revealed ? value : masked}
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
        onClick={() => setRevealed((r) => !r)}
        aria-label={revealed ? 'Hide variable value' : 'Show variable value'}
      >
        {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
      </Button>
    </span>
  )
}

/** Local-state wrapper so a committed row's value field can offer `{{var}}` chips +
 * autocomplete while keeping the same "commit on blur, only if changed" semantics
 * the previous plain `<Input defaultValue>` had. */
export function EditableVariableValue({
  initialValue,
  onCommit,
  suggestions,
  secretLike,
  onSecretChange,
  variableKey,
  ownSecret,
  otherCopies,
  placeholder = 'value',
  autoFocus = false,
}: {
  initialValue: string
  onCommit: (value: string) => void
  suggestions: VariableSuggestion[]
  placeholder?: string
  /** Focus the field on mount (revealed, even when `secretLike`). */
  autoFocus?: boolean
  /** Mask this row behind a reveal toggle by default (2026-08-20 UX audit P2-11) —
   *  matches the Headers tab's Authorization mask/reveal pattern. Still editable
   *  once revealed; this only gates the at-rest display. It is the row's Secret switch,
   *  or the name guess when the variable has none (VAR-SECRET-FLAG). */
  secretLike?: boolean
  /** Shows the Secret switch for this row (the variable's name labels it); called with the value the user
   *  switched it to. The switch shows and saves the row's own state (`rowSecret`), while `secretLike` is the
   *  combined result across scopes, so a row that is off but still hidden says why instead of looking broken. */
  onSecretChange?: (secret: boolean) => void
  variableKey?: string
  ownSecret?: boolean
  /** Where the same name can still be secret (for the lock's tooltip when this row is off but still hidden). */
  otherCopies?: string
}) {
  const [value, setValue] = useState(initialValue)
  const [revealed, setRevealed] = useState(autoFocus)
  const own = ownSecret ?? secretLike === true
  const secretSwitch = onSecretChange && (
    <SecretSwitch secret={own} forced={!own && secretLike === true} otherCopies={otherCopies} variableKey={variableKey ?? ''} onChange={onSecretChange} />
  )

  if (secretLike && !revealed) {
    const masked = value ? '•'.repeat(Math.min(value.length, 24)) : ''
    return (
      <span className={`${VARIABLE_VALUE_CELL} h-7 flex items-center gap-1 font-mono text-xs text-muted-foreground`}>
        <span className="truncate" title="Click to reveal">{masked || '(empty)'}</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setRevealed(true)}
          aria-label="Show variable value"
        >
          <Eye size={12} />
        </Button>
        {secretSwitch}
      </span>
    )
  }

  return (
    <span className={`${VARIABLE_VALUE_CELL} flex items-center gap-1`}>
      <VariableInput
        value={value}
        onChange={setValue}
        onBlur={() => { if (value !== initialValue) onCommit(value) }}
        suggestions={suggestions}
        placeholder={placeholder}
        aria-label="Variable value"
        className="flex-1 h-7 font-mono text-xs truncate"
        autoFocus={autoFocus}
        chips
      />
      {secretLike && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setRevealed(false)}
          aria-label="Hide variable value"
        >
          <EyeOff size={12} />
        </Button>
      )}
      {secretSwitch}
    </span>
  )
}

/** The Secret switch on a variable row (VAR-SECRET-FLAG): on, the value is hidden here and masked
 *  in History, Examples, Workflow runs and exports; off, it shows as typed, whatever the name.
 *  `forced`: this row is off but the same name is still secret elsewhere (another scope's switch,
 *  or a copy never switched with a credential-like name), so pressing it here would change nothing. */
function SecretSwitch({ secret, forced, otherCopies = 'another variable', variableKey, onChange }: { secret: boolean; forced: boolean; otherCopies?: string; variableKey: string; onChange: (secret: boolean) => void }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      // A forced lock must look inert (Button only dims `disabled`, not `aria-disabled`): dimmed, no hover colour, no press movement.
      className={`h-7 w-7 p-0 shrink-0 ${secret ? 'text-primary' : 'text-muted-foreground'} ${forced ? 'opacity-50 cursor-not-allowed hover:bg-transparent hover:text-muted-foreground active:translate-y-0' : 'hover:text-foreground'}`}
      // aria-disabled, not disabled: the lock stays keyboard-focusable so its tooltip's reason can be reached.
      onClick={() => { if (!forced) onChange(!secret) }}
      aria-disabled={forced || undefined}
      aria-pressed={secret}
      aria-label={`Secret: ${variableKey}`}
      title={forced
        ? `Still hidden: ${otherCopies} with this name is secret (or was never switched and its name looks like a credential). Switch that one off too.`
        : secret
          ? 'Secret: hidden here and masked in History, Examples, Workflow runs and exports. Click to show it normally.'
          : 'Not secret: shown as typed. Click to hide it here and mask it in History, Examples, Workflow runs and exports.'}
    >
      {secret ? <Lock size={12} /> : <LockOpen size={12} />}
    </Button>
  )
}

/** P0-2: `base_url`/`baseURL`/etc. look like the base-URL mechanism but are just an
 * inert variable — only the exact key `baseUrl` feeds `resolveBaseUrl`. */
export function BaseUrlNearMissWarning({ variableKey }: { variableKey: string }) {
  return (
    <span
      className="shrink-0 text-amber-700 dark:text-amber-400"
      title={`"${variableKey}" won't be used as the base URL — only the exact key "baseUrl" is. Rename it to baseUrl, or it will be treated as a normal, unused variable.`}
    >
      <AlertTriangle className="w-3 h-3" />
    </span>
  )
}
