import { useState } from 'react'
import { Plus, X, FileCode2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import { CreateDTOFromBodyDialog } from '@/features/dtos/components/CreateDTOFromBodyDialog'
import { VariableInput } from '@/features/request/components/VariableInput'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formRowKind, retypeFormRow } from '@/lib/serializeBody'
import type { FormRowKind } from '@/lib/serializeBody'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { Field } from '@/types/field'
import type { FormBodyRow } from '@/types/request'

const EMPTY_ROWS: FormBodyRow[] = []

const KIND_LABELS: Record<FormRowKind, string> = {
  text: 'Text',
  number: 'Number',
  boolean: 'True/false',
  null: 'Empty (null)',
  list: 'List',
  object: 'Object',
}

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
  const variableSuggestions = useAllVariableSuggestions(projectId)

  const [dialogOpen, setDialogOpen] = useState(false)

  const fieldByName = new Map<string, Field>(dtoFields.map((f) => [f.name, f]))
  const filledRows = rows.filter((r) => r.enabled && r.key.trim() !== '')
  const showSaveButton = filledRows.length > 0 && !hasDTO && !!endpointId && !!projectId

  // Persistence happens only via RequestPanel's manual Save action; the
  // unsaved-changes dot is derived from a draft-vs-saved diff (see
  // `lib/endpointDraftDiff.ts`), so row edits no longer need to flag it themselves.
  function handleAddFormRow() {
    addFormRow(tabId)
  }

  function handleUpdateFormRow(rowId: string, patch: Partial<Omit<FormBodyRow, 'id'>>) {
    updateFormRow(tabId, rowId, patch)
  }

  function handleRetypeRow(row: FormBodyRow, kind: FormRowKind) {
    const { value, literal } = retypeFormRow(row, kind)
    updateFormRow(tabId, row.id, { value, literal })
  }

  function handleRemoveFormRow(rowId: string) {
    removeFormRow(tabId, rowId)
  }

  return (
    <div className="@container flex flex-col gap-0">
      {/* Column headers */}
      <div className="grid grid-cols-[20px_minmax(140px,1fr)_minmax(0,1fr)_104px_28px] items-center gap-1 px-2 pt-2 pb-1">
        <span />
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Key</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Value</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Sent as</span>
        <span />
      </div>

      {/* Rows */}
      {rows.map((row) => {
        const meta = fieldByName.get(row.key)
        return (
          <div
            key={row.id}
            className={cn(
              'grid grid-cols-[20px_minmax(140px,1fr)_minmax(0,1fr)_104px_28px] items-center gap-1 px-2 py-0.5',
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
                <span className="hidden @min-[520px]:inline text-[11px] font-mono shrink-0 text-muted-foreground">
                  {meta.type}
                </span>
              )}
              {meta && <FieldFlags required={meta.required} nullable={false} side="request" className="shrink-0" />}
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

            {/* Sent as — Text sends the value as a string; the other types send it as that type */}
            <Select
              value={formRowKind(row)}
              onValueChange={(kind) => handleRetypeRow(row, kind as FormRowKind)}
            >
              <SelectTrigger
                size="sm"
                className="h-7 w-[104px] text-xs"
                aria-label={`Sent as for ${row.key || 'unnamed'}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(KIND_LABELS) as FormRowKind[]).map((kind) => (
                  <SelectItem key={kind} value={kind} className="text-xs">
                    {KIND_LABELS[kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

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
