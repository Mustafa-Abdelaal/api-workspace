import { X, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ExtractRowDraft } from '@/lib/stepDraft'
import type { VariableExtractionScope } from '@/types/scenario'

const EXTRACT_SCOPES: VariableExtractionScope[] = ['env', 'project', 'global']

interface StepExtractRowsProps {
  rows: ExtractRowDraft[]
  onChange: (rows: ExtractRowDraft[]) => void
  disabled?: boolean
}

/**
 * Local-state row editor for a Scenario Step's Extract Variables rules — mirrors
 * `StepHeaderRows`' row UX (add/remove affordance, plain inputs) in place of the
 * raw-JSON textarea it replaces (Finding 2/6 follow-up).
 */
export function StepExtractRows({ rows, onChange, disabled }: StepExtractRowsProps) {
  function updateRow(id: string, patch: Partial<ExtractRowDraft>) {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removeRow(id: string) {
    onChange(rows.filter((row) => row.id !== id))
  }

  function addRow() {
    onChange([...rows, { id: crypto.randomUUID(), jsonPath: '', variableKey: '', scope: 'env' }])
  }

  return (
    <div className="flex flex-col gap-1">
      {rows.map((row) => (
        <div key={row.id} className="flex items-center gap-1">
          <Input
            value={row.jsonPath}
            onChange={(e) => updateRow(row.id, { jsonPath: e.target.value })}
            placeholder="jsonPath (e.g. data.token)"
            aria-label="Extract jsonPath"
            className="h-6 text-[11px] font-mono flex-1 min-w-0"
            disabled={disabled}
          />
          <Input
            value={row.variableKey}
            onChange={(e) => updateRow(row.id, { variableKey: e.target.value })}
            placeholder="Variable key"
            aria-label="Extract variable key"
            className="h-6 text-[11px] flex-1 min-w-0"
            disabled={disabled}
          />
          <Select
            value={row.scope}
            onValueChange={(v) => updateRow(row.id, { scope: v as VariableExtractionScope })}
            disabled={disabled}
          >
            <SelectTrigger size="sm" className="h-6 w-20 text-[11px] shrink-0" aria-label="Extract scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EXTRACT_SCOPES.map((scope) => (
                <SelectItem key={scope} value={scope} className="text-[11px]">
                  {scope}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removeRow(row.id)}
            aria-label="Remove extract rule"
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
        Add Extract Rule
      </Button>
    </div>
  )
}
