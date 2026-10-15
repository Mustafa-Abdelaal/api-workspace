import { X, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { VariableInput } from '@/features/request/components/VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

export interface HeaderRowDraft {
  id: string
  key: string
  value: string
}

interface StepHeaderRowsProps {
  headers: HeaderRowDraft[]
  onChange: (headers: HeaderRowDraft[]) => void
  suggestions: VariableSuggestion[]
  disabled?: boolean
  /** What the rows are: a step's headers (default) or its URL's query params — only the
   *  names, placeholders and the add button's label differ. */
  kind?: 'header' | 'query'
}

const ROW_COPY = {
  header: { name: 'Header name', value: 'Header value', placeholder: 'Value', remove: 'Remove header', add: 'Add Header' },
  query: { name: 'Query param name', value: 'Query param value', placeholder: 'Value', remove: 'Remove query param', add: 'Add Param' },
} as const

/**
 * Local-state header row editor for a Scenario Step — mirrors `HeadersEditor`'s
 * row UX (key/value pair + remove button + add-row affordance, `VariableInput`
 * for `{{var}}` autocomplete) without its per-tab Zustand coupling, since a
 * scenario step's headers live in the form's own `StepDraft` state, not
 * `useUIStore.requestDrafts`.
 */
export function StepHeaderRows({ headers, onChange, suggestions, disabled, kind = 'header' }: StepHeaderRowsProps) {
  const copy = ROW_COPY[kind]

  function updateRow(id: string, patch: Partial<HeaderRowDraft>) {
    onChange(headers.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removeRow(id: string) {
    onChange(headers.filter((row) => row.id !== id))
  }

  function addRow() {
    onChange([...headers, { id: crypto.randomUUID(), key: '', value: '' }])
  }

  return (
    <div className="flex flex-col gap-1">
      {headers.map((row) => (
        <div key={row.id} className="flex items-center gap-1">
          <div className="flex-1 min-w-0">
            <VariableInput
              value={row.key}
              onChange={(key) => updateRow(row.id, { key })}
              suggestions={suggestions}
              placeholder={copy.name}
              aria-label={copy.name}
              className="h-6 text-[11px]"
              chips
            />
          </div>
          <div className="flex-1 min-w-0">
            <VariableInput
              value={row.value}
              onChange={(value) => updateRow(row.id, { value })}
              suggestions={suggestions}
              placeholder={copy.placeholder}
              aria-label={copy.value}
              className="h-6 text-[11px]"
              chips
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removeRow(row.id)}
            aria-label={copy.remove}
            disabled={disabled}
          >
            <X size={11} />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-1.5 text-[10px] text-muted-foreground self-start flex items-center gap-1"
        onClick={addRow}
        disabled={disabled}
      >
        <Plus size={10} />
        {copy.add}
      </Button>
    </div>
  )
}
