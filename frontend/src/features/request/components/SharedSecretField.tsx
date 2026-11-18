import { useState } from 'react'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { VariableInput } from './VariableInput'
import { freeVariableName } from '@/lib/freeVariableName'
import { useUpsertVariableOverrideIn } from '@/features/variables/queries/usePersonalVariables'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { toast } from 'sonner'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

/** Matches `OAuth2AuthFields`: a value is a literal secret unless it is a lone `{{variable}}`. */
const VARIABLE_ONLY_RE = /^\s*\{\{[^{}]+\}\}\s*$/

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
  )
}
