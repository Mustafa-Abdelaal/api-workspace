import { useState } from 'react'
import { Plus, X, FileCode2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { FIELD_TYPE_COLOR } from '@/lib/constants'
import { CreateDTOFromBodyDialog } from '@/features/dtos/components/CreateDTOFromBodyDialog'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { Field } from '@/types/field'
import type { FormBodyRow } from '@/types/request'

const EMPTY_ROWS: FormBodyRow[] = []

interface FormBodyEditorProps {
  tabId: string
  dtoFields: Field[]
  endpointId?: string
  endpointName?: string | null
  projectId?: string
  hasDTO?: boolean
  onNavigateToContract?: () => void
}

export function FormBodyEditor({
  tabId,
  dtoFields,
  endpointId,
  endpointName,
  projectId,
  hasDTO,
  onNavigateToContract,
}: FormBodyEditorProps) {
  const rows          = useUIStore((s) => s.formRows[tabId] ?? EMPTY_ROWS)
  const addFormRow    = useUIStore((s) => s.addFormRow)
  const updateFormRow = useUIStore((s) => s.updateFormRow)
  const removeFormRow = useUIStore((s) => s.removeFormRow)
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const variableSuggestions = useAllVariableSuggestions(projectId)

  const [dialogOpen, setDialogOpen] = useState(false)

  const fieldByName = new Map<string, Field>(dtoFields.map((f) => [f.name, f]))
  const filledRows = rows.filter((r) => r.enabled && r.key.trim() !== '')
  const showSaveButton = filledRows.length > 0 && !hasDTO && !!endpointId && !!projectId

  // Marks the tab unsaved on every row edit — persistence happens only via
  // RequestPanel's manual Save action, matching HeadersEditor/ParamsEditor
  // (2026-08-31: the endpoint's `body` column didn't exist until now, so this never
  // had anywhere to report to — the Save button/Ctrl+S never appeared for a body-only
  // edit, which is why a typed-in body silently never persisted).
  function markBodyUnsaved() {
    if (!endpointId) return
    setSaveStatus(tabId, 'unsaved')
  }

  function handleAddFormRow() {
    addFormRow(tabId)
    markBodyUnsaved()
  }

  function handleUpdateFormRow(rowId: string, patch: Partial<Omit<FormBodyRow, 'id'>>) {
    updateFormRow(tabId, rowId, patch)
    markBodyUnsaved()
  }

  function handleRemoveFormRow(rowId: string) {
    removeFormRow(tabId, rowId)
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
      {rows.map((row) => {
        const meta = fieldByName.get(row.key)
        return (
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
              onChange={(e) => handleUpdateFormRow(row.id, { enabled: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-border accent-foreground cursor-pointer"
              aria-label={`Enable row ${row.key || 'unnamed'}`}
            />

            {/* Key */}
            <div className="flex items-center gap-1 min-w-0">
              <VariableInput
                value={row.key}
                onChange={(value) => handleUpdateFormRow(row.id, { key: value })}
                suggestions={variableSuggestions}
                placeholder="key"
                className="h-7 flex-1 min-w-0 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
                aria-label="Row key"
                chips
              />
              {meta && (
                <span className={cn('text-[10px] font-mono shrink-0', FIELD_TYPE_COLOR[meta.type])}>
                  {meta.type}
                </span>
              )}
              {meta?.required && (
                <span className="text-[10px] font-mono text-yellow-700 dark:text-yellow-400 border border-yellow-700/40 dark:border-yellow-400/40 rounded px-1 shrink-0">
                  req
                </span>
              )}
            </div>

            {/* Value */}
            <VariableInput
              value={row.value}
              onChange={(value) => handleUpdateFormRow(row.id, { value })}
              suggestions={variableSuggestions}
              placeholder="value"
              className="h-7 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
              aria-label="Row value"
              chips
            />

            {/* Delete */}
            <button
              type="button"
              onClick={() => handleRemoveFormRow(row.id)}
              className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded"
              aria-label={`Remove row ${row.key || 'unnamed'}`}
            >
              <X size={12} />
            </button>
          </div>
        )
      })}

      {/* Footer actions */}
      <div className="flex items-center gap-2 px-2 py-2">
        <button
          type="button"
          onClick={handleAddFormRow}
          className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
        >
          <Plus size={11} />
          Add Row
        </button>

        {showSaveButton && (
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
          >
            <FileCode2 size={11} />
            Save as Request Schema
          </button>
        )}
      </div>

      {dialogOpen && endpointId && projectId && (
        <CreateDTOFromBodyDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          endpointId={endpointId}
          endpointName={endpointName ?? null}
          projectId={projectId}
          rows={rows}
          onSuccess={() => onNavigateToContract?.()}
        />
      )}
    </div>
  )
}
