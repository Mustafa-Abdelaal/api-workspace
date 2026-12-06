import { useState, type FormEvent } from 'react'
import { AlertTriangle, Eye, EyeOff, KeyRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { VariableInput } from './VariableInput'
import { freeVariableName } from '@/lib/freeVariableName'
import { useGlobalVariableList, useUpsertVariableOverrideIn, useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { toast } from 'sonner'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

/** Matches `OAuth2AuthFields`: a value is a literal secret unless it is a lone `{{variable}}`. */
const VARIABLE_ONLY_RE = /^\s*\{\{[^{}]+\}\}\s*$/

/** The `{{name}}` a value is a lone reference to, or `null` when it is anything else
 *  (a literal, an empty field, or a string with text around the reference). */
// eslint-disable-next-line react-refresh/only-export-components -- loneVariableKey is a companion helper consumed by StepAuthFields
export function loneVariableKey(value: string): string | null {
  return VARIABLE_ONLY_RE.test(value) ? value.trim().slice(2, -2).trim() : null
}

const FIELD_CLASS =
  'h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none'

const MARKER_CLASS =
  'inline-flex items-center justify-center gap-0.5 shrink-0 h-6 w-6 rounded-sm border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 px-1 text-[10px] font-sans text-amber-700 dark:text-amber-400 cursor-default'

interface SharedSecretFieldProps {
  projectId: string
  value: string
  onChange: (value: string) => void
  suggestions: VariableSuggestion[]
  /** Accessible-name subject of the eye buttons: `Bearer token` / `Basic auth password`. */
  label: string
  nameBase: string
  placeholder?: string
  className?: string
}

export function SharedSecretField({
  projectId,
  value,
  onChange,
  suggestions,
  label,
  nameBase,
  placeholder,
  className,
}: SharedSecretFieldProps) {
  const [revealed, setRevealed] = useState(false)
  const upsert = useUpsertVariableOverrideIn(projectId)
  const { environmentId } = useGoverningEnvironment(projectId)
  const fieldClass = cn(FIELD_CLASS, className)
  // Not literal: a `{{variable}}` reference or an empty field — never masked, never marked.
  const isLiteral = value.trim() !== '' && !VARIABLE_ONLY_RE.test(value)
  // A lone `{{name}}` this user has no value for: a teammate who moved their token into their
  // own variable left the shared endpoint pointing at a name only they fill in.
  const referencedKey = loneVariableKey(value)

  function moveToMyVariable() {
    const key = freeVariableName(nameBase, suggestions.map((s) => s.key))
    const request = upsert.mutateAsync({ key, value, environmentId })
    request
      .then(() => {
        onChange(`{{${key}}}`)
        setRevealed(false)
        toast.success(`Saved as your {{${key}}} — only you use it`)
      })
      .catch(() => {
        // The hook already toasts API errors; the field keeps its literal value so nothing is lost.
      })
  }

  // The input stays at a stable position whether the value is a plain reference or a
  // revealed literal (position 0), so typing into an empty field never swaps the DOM
  // node out from under the user. Only the masked state swaps in the bullets, which is
  // click-driven (mount with a saved literal, or Hide), never mid-typing.
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <span className="flex items-center gap-1 min-w-0">
        {!isLiteral || revealed ? (
          <VariableInput
            className={fieldClass}
            placeholder={placeholder}
            value={value}
            onChange={(v) => {
              setRevealed(true)
              onChange(v)
            }}
            suggestions={suggestions}
            aria-label={label}
          />
        ) : (
          <>
            <span className={cn('truncate flex-1 min-w-0 text-muted-foreground', FIELD_CLASS)}>
              {'•'.repeat(Math.min(value.length, 24))}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
              onClick={() => setRevealed(true)}
              aria-label={`Show ${label.toLowerCase()}`}
            >
              <Eye size={12} />
            </Button>
          </>
        )}
        {isLiteral && revealed && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => setRevealed(false)}
            aria-label={`Hide ${label.toLowerCase()}`}
          >
            <EyeOff size={12} />
          </Button>
        )}
        {isLiteral && (
          <>
            <Tooltip>
              <TooltipTrigger className={MARKER_CLASS} aria-label="Everyone on this project can read this">
                <KeyRound size={10} aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end" className="max-w-sm">
                Everyone on this project can read this
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger render={
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={upsert.isPending}
                  onClick={moveToMyVariable}
                >
                  Move to my variable
                </Button>
              } />
              <TooltipContent side="bottom" align="end" className="max-w-sm">
                Saves the value as your own variable and uses it here. Only you can see it.
              </TooltipContent>
            </Tooltip>
          </>
        )}
      </span>
      <MissingValueGuard projectId={projectId} varKey={referencedKey ?? ''} suggestions={suggestions} />
    </div>
  )
}

/** True once every list the field's suggestions are built from has answered, so the
 *  "no value" note never flashes while they load. */
function useVariablesLoaded(projectId: string, environmentId: string | null): boolean {
  const overrides = useVariableOverrideList(projectId)
  const projectVariables = useProjectVariableList(projectId)
  const environmentVariables = useEnvironmentVariableList(environmentId)
  const globalVariables = useGlobalVariableList()
  return overrides.isFetched && projectVariables.isFetched && globalVariables.isFetched
    && (environmentId === null || environmentVariables.isFetched)
}

interface MissingValueGuardProps {
  projectId: string
  /** The lone `{{name}}` to check, or `''` when the field is not a lone reference (renders nothing). */
  varKey: string
  suggestions: VariableSuggestion[]
}

/** Renders the amber **No value** note for `varKey` unless a suggestion already covers it —
 *  a non-empty own value, or a `workflow`-scope name an earlier step of this Workflow extracts
 *  (its value is `''` until a Run fills it). Mounted only for a lone `{{variable}}`, so the
 *  variable-list queries never fire for a literal or empty field. */
export function MissingValueGuard({ projectId, varKey, suggestions }: MissingValueGuardProps) {
  const { environmentId } = useGoverningEnvironment(projectId)
  const variablesLoaded = useVariablesLoaded(projectId, environmentId)
  const covered = suggestions.some((s) => s.key === varKey && (s.value !== '' || s.scope === 'workflow'))
  if (varKey === '' || !variablesLoaded || covered) return null
  return <MissingValueNote projectId={projectId} environmentId={environmentId} varKey={varKey} />
}

interface MissingValueNoteProps {
  projectId: string
  environmentId: string | null
  varKey: string
}

/** Tells a member that the shared auth points at a variable they have no value for, and lets
 *  them save their own value right here (an override for the selected environment, like
 *  Move to my variable), so a teammate's moved token never turns into a silent 401. */
function MissingValueNote({ projectId, environmentId, varKey }: MissingValueNoteProps) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const upsert = useUpsertVariableOverrideIn(projectId)

  function save(event: FormEvent) {
    event.preventDefault()
    if (draft === '') return
    upsert.mutateAsync({ key: varKey, value: draft, environmentId })
      .then(() => {
        setAdding(false)
        setDraft('')
        toast.success(`Saved your {{${varKey}}} — only you use it`)
      })
      .catch(() => {
        // The hook already toasts API errors; the typed value stays so the user can retry.
      })
  }

  const reason = "Send can't fill it in, so the server will likely refuse. A teammate may keep their own value."
  const reference = `{{${varKey}}}`

  return (
    <div className="flex items-center gap-1 min-w-0">
      <Tooltip>
        <TooltipTrigger
          className="inline-flex items-center gap-1 shrink-0 h-6 rounded-sm border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 px-1.5 text-[11px] text-amber-700 dark:text-amber-400 cursor-default"
          aria-label={`No value for ${reference}. ${reason}`}
        >
          <AlertTriangle size={11} aria-hidden="true" />
          No value <code className="font-mono">{reference}</code>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" className="max-w-sm">
          You have no value for {reference}. {reason}
        </TooltipContent>
      </Tooltip>
      {adding ? (
        <form className="flex items-center gap-1 min-w-0 flex-1" onSubmit={save}>
          <Input
            type="password"
            autoComplete="off"
            className="h-7 text-xs font-mono flex-1 min-w-0"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={`Your value for ${varKey}`}
            autoFocus
          />
          <Button type="submit" size="sm" disabled={draft === '' || upsert.isPending}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => { setAdding(false); setDraft('') }}>
            Cancel
          </Button>
        </form>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
          Add my value
        </Button>
      )}
    </div>
  )
}
