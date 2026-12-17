import { useId } from 'react'
import { AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { isOffEnumValue, offEnumMessage } from '@/lib/enumValue'
import { VariableInput } from './VariableInput'
import { EnumValueInput } from './EnumValueInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { QueryParamDoc } from '@/types/endpoint'

interface PathParamRowsProps {
  /** `:name` keys in URL order (`extractPathParamKeys`). Derived from the URL, so rows are
   *  never added or removed here — edit the URL to rename or drop one. */
  keys: string[]
  values: Record<string, string> | null | undefined
  onChange: (key: string, value: string) => void
  suggestions: VariableSuggestion[]
  /** Workflow step cards' compact row height (`h-6`) instead of the request builder's `h-7`. */
  dense?: boolean
  /** Reserves the query-param table's checkbox (`w-3`) and remove-button (`w-6`) columns, so
   *  the Params tab's Path and Query rows share one Key/Value column edge. */
  gutters?: boolean
  /** What the document says about a key: its type, and allowed values to pick from. */
  docs?: QueryParamDoc[] | null
}

/** Value rows for a URL's Postman-style `:name` path params, shared by the endpoint Params
 *  tab and Workflow step cards. A value may be a literal or a `{{variable}}`; an empty one
 *  blocks Send/Run until it's filled (`buildExecutionRequest`). */
export function PathParamRows({ keys, values, onChange, suggestions, dense = false, gutters = false, docs }: PathParamRowsProps) {
  const sizing = dense ? 'h-6 text-[11px]' : 'h-7 text-xs'
  const workflowSuggestions = suggestions.filter((s) => s.scope === 'workflow')
  const idBase = useId()

  return (
    <div className="flex flex-col gap-0.5">
      {keys.map((key) => {
        const match = workflowSuggestions.find((s) => s.key.toLowerCase().includes(key.toLowerCase()))
        // Fall back to the newest workflow variable only when it is an id (`id`, `user_id`, `orderId`):
        // a `token` variable is no hint for a path segment.
        const last = workflowSuggestions[workflowSuggestions.length - 1]
        const chosen = match ?? (last && /^id$|_id$|Id$/.test(last.key) ? last : undefined)
        const placeholder = chosen ? `required, e.g. {{${chosen.key}}}` : 'required'
        const value = values?.[key] ?? ''
        const doc = docs?.find((d) => d.key === key)
        const allowed = doc?.enum_values?.length ? doc.enum_values : null
        const offEnum = allowed !== null && isOffEnumValue(value, allowed)
        const enumNoteId = offEnum ? `${idBase}-${key}-enum` : undefined
        return (
          <div key={key} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1">
              {gutters && <span className="w-3 shrink-0" aria-hidden="true" />}
              <div className="flex-1 min-w-0 flex items-center gap-1">
                {/* Full-strength border token: at `/50` Duelist's already-translucent border
                    computes to ~7% alpha and the dashed "derived, read-only" cell disappears. */}
                <span
                  className={cn(
                    'flex-1 min-w-0 flex items-center px-2 rounded border border-dashed border-border font-mono text-muted-foreground truncate select-none',
                    sizing,
                  )}
                  title="From the URL. Edit the URL to rename or remove it."
                >
                  :{key}
                </span>
                {doc?.type && <span className="shrink-0 text-[11px] font-mono text-muted-foreground">{doc.type}</span>}
              </div>
              <div className="flex-1 min-w-0">
                {allowed ? (
                  <EnumValueInput
                    value={value}
                    onChange={(next) => onChange(key, next)}
                    allowed={allowed}
                    labels={doc?.enum_labels ?? null}
                    suggestions={suggestions}
                    label={`Path param ${key} value`}
                    name={key}
                    aria-describedby={enumNoteId}
                  />
                ) : (
                  <VariableInput
                    value={value}
                    onChange={(next) => onChange(key, next)}
                    suggestions={suggestions}
                    placeholder={placeholder}
                    aria-label={`Path param ${key} value`}
                    className={cn('font-mono', sizing)}
                    chips
                  />
                )}
              </div>
              {gutters && <span className="w-6 shrink-0" aria-hidden="true" />}
            </div>
            {offEnum && (
              <p id={enumNoteId} className={cn('flex items-start gap-1 text-[11px] leading-snug text-amber-700 dark:text-amber-400', gutters && 'pl-4 pr-7')}>
                <AlertTriangle size={11} aria-hidden="true" className="mt-px shrink-0" />
                <span className="min-w-0 break-words">{offEnumMessage(allowed, doc?.enum_labels ?? null)}</span>
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}