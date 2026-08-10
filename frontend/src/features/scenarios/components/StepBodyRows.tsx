import { X, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { VariableInput } from '@/features/request/components/VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { StepBodyRowDraft } from '@/lib/stepDraft'

interface StepBodyRowsProps {
  rows: StepBodyRowDraft[]
  onChange: (rows: StepBodyRowDraft[]) => void
  suggestions: VariableSuggestion[]
  disabled?: boolean
}

/**
 * Local-state Form-mode body row editor for a Scenario Step — the default
 * authoring surface for the step body (Raw/JSON stays available as the
 * explicit secondary mode, see docs/rules/postman-ui.md "Form-First Input
 * Principle"). Mirrors `StepHeaderRows`'s local-state pattern plus an
 * enabled toggle, matching `FormBodyEditor`'s row shape.
 */
export function StepBodyRows({ rows, onChange, suggestions, disabled }: StepBodyRowsProps) {
  function updateRow(id: string, patch: Partial<StepBodyRowDraft>) {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removeRow(id: string) {
    onChange(rows.filter((row) => row.id !== id))
  }

  function addRow() {
    onChange([...rows, { id: crypto.randomUUID(), key: '', value: '', enabled: true }])
  }

  return (
    <div className="flex flex-col gap-1">
      {rows.map((row) => (
        <div key={row.id} className={`flex items-center gap-1 ${!row.enabled ? 'opacity-50' : ''}`}>
          <Checkbox
            checked={row.enabled}
            onCheckedChange={(checked) => updateRow(row.id, { enabled: checked === true })}
            aria-label={`Enable row ${row.key || 'unnamed'}`}
          />
          <div className="flex-1 min-w-0">
            <VariableInput
              value={row.key}
              onChange={(key) => updateRow(row.id, { key })}
              suggestions={suggestions}
              placeholder="key"
              aria-label="Body row key"
              className="h-6 text-[11px]"
              chips
            />
          </div>
          <div className="flex-1 min-w-0">
            <VariableInput
              value={row.value}
              onChange={(value) => updateRow(row.id, { value })}
              suggestions={suggestions}
              placeholder="value"
              aria-label="Body row value"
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
            aria-label="Remove body row"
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
        Add Row
      </Button>
    </div>
  )
}
