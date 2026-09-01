import { Plus, X, Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { FormBodyRow } from '@/types/request'

const EMPTY_ROWS: FormBodyRow[] = []

interface UrlencodedBodyEditorProps {
  tabId: string
  projectId?: string
  endpointId?: string
}

/**
 * Body editor for `application/x-www-form-urlencoded` — key/value rows that
 * serialize to `key=value&key2=value2` (not JSON, unlike Form mode's rows).
 * "Load from Form" copies the Form tab's current rows here so switching
 * encoders on the same fields doesn't require retyping them.
 */
export function UrlencodedBodyEditor({ tabId, projectId, endpointId }: UrlencodedBodyEditorProps) {
  const rows                    = useUIStore((s) => s.urlencodedRows[tabId] ?? EMPTY_ROWS)
  const formRows                = useUIStore((s) => s.formRows[tabId] ?? EMPTY_ROWS)
  const addUrlencodedRow        = useUIStore((s) => s.addUrlencodedRow)
  const updateUrlencodedRow     = useUIStore((s) => s.updateUrlencodedRow)
  const removeUrlencodedRow     = useUIStore((s) => s.removeUrlencodedRow)
  const loadUrlencodedRowsFromForm = useUIStore((s) => s.loadUrlencodedRowsFromForm)
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const variableSuggestions = useAllVariableSuggestions(projectId)

  const hasFormRows = formRows.some((r) => r.key.trim())

  // Marks the tab unsaved on every row edit — see FormBodyEditor's matching comment.
  function markBodyUnsaved() {
    if (!endpointId) return
    setSaveStatus(tabId, 'unsaved')
  }

  function handleAddUrlencodedRow() {
    addUrlencodedRow(tabId)
    markBodyUnsaved()
  }

  function handleUpdateUrlencodedRow(rowId: string, patch: Partial<Omit<FormBodyRow, 'id'>>) {
    updateUrlencodedRow(tabId, rowId, patch)
    markBodyUnsaved()
  }

  function handleRemoveUrlencodedRow(rowId: string) {
    removeUrlencodedRow(tabId, rowId)
    markBodyUnsaved()
  }

  function handleLoadFromForm() {
    loadUrlencodedRowsFromForm(tabId)
    markBodyUnsaved()
  }

  return (
    <div className="flex flex-col gap-0">
      {/* Column headers */}
      <div className="grid grid-cols-[20px_1fr_1fr_auto] items-center gap-1 px-2 pt-2 pb-1">
        <span />
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Key</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Value</span>
        <span />
      </div>

      {/* Rows */}
      {rows.map((row) => (
        <div
          key={row.id}
          className={cn(
            'grid grid-cols-[20px_1fr_1fr_auto] items-center gap-1 px-2 py-0.5',
            !row.enabled && 'opacity-50',
          )}
        >
          {/* Enabled toggle */}
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => handleUpdateUrlencodedRow(row.id, { enabled: e.target.checked })}
            className="h-3.5 w-3.5 rounded border-border accent-foreground cursor-pointer"
            aria-label={`Enable row ${row.key || 'unnamed'}`}
          />

          {/* Key */}
          <VariableInput
            value={row.key}
            onChange={(value) => handleUpdateUrlencodedRow(row.id, { key: value })}
            suggestions={variableSuggestions}
            placeholder="key"
            className="h-7 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
            aria-label="Row key"
            chips
          />

          {/* Value */}
          <VariableInput
            value={row.value}
            onChange={(value) => handleUpdateUrlencodedRow(row.id, { value })}
            suggestions={variableSuggestions}
            placeholder="value"
            className="h-7 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
            aria-label="Row value"
            chips
          />

          {/* Delete */}
          <button
            type="button"
            onClick={() => handleRemoveUrlencodedRow(row.id)}
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded"
            aria-label={`Remove row ${row.key || 'unnamed'}`}
          >
            <X size={12} />
          </button>
        </div>
      ))}

      {/* Footer actions */}
      <div className="flex items-center gap-2 px-2 py-2">
        <button
          type="button"
          onClick={handleAddUrlencodedRow}
          className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
        >
          <Plus size={11} />
          Add Row
        </button>

        {hasFormRows && (
          <button
            type="button"
            onClick={handleLoadFromForm}
            className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
          >
            <Download size={11} />
            Load from Form
          </button>
        )}
      </div>
    </div>
  )
}
