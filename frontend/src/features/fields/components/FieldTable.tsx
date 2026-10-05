import { useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FieldRow } from './FieldRow'
import { NewFieldRow } from './NewFieldRow'
import { AlsoOnEnvironments } from './FieldEnvironmentNotes'
import { compareFields, type FieldComparison } from '@/lib/sourceFieldDiff'
import { FIELD_DETAILS_HEADER, FIELD_ROW_GRID, defaultForm, type FieldForm } from './fieldFormUtils'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import type { FieldSide } from './FieldFlags'
import { cn } from '@/lib/utils'
import type { Field, CreateFieldPayload, UpdateFieldPayload } from '@/types/field'

interface PendingRow {
  id: string
  form: FieldForm
}

interface FieldTableProps {
  fields: Field[] | undefined
  isLoading: boolean
  canEdit: boolean
  /** Submits every currently-valid pending row (non-empty name) in one batch call —
   *  fire-and-forget, matching the previous single-add flow's own behavior (the form
   *  cleared immediately on submit, before the mutation settled; a failure surfaces
   *  via the mutation's own error toast rather than restoring the rows here). */
  onCreateBatch: (payloads: CreateFieldPayload[]) => void
  onUpdate: (id: string, payload: UpdateFieldPayload) => void
  /** `onSuccess` is forwarded to the underlying mutate() call so the Undo toast below only
   *  fires once the delete actually confirms — not optimistically before the request settles. */
  onDelete: (id: string, onSuccess?: () => void) => void
  isCreating?: boolean
  isPending?: boolean
  /** Names also defined on the parent resource — flagged as shadowing an inherited
   *  field (2026-08-20 UX audit P2-5). Omitted/empty when the resource has no parent. */
  shadowedNames?: Set<string>
  /** Field name to scroll to and highlight, set when arriving from a response field's
   *  "View in contract" action (2026-08-20 UX audit §19/§20). */
  highlightFieldName?: string | null
  /** The same field list as each Source Sync environment has it (ADR 031 §7): rows get per-field
   *  notes and fields only other environments have are listed under the table. */
  environments?: FieldComparison | null
  /** Request fields mark `required`, response fields mark `optional` (see FieldFlags). */
  side: FieldSide
  /** Accessible name of the field table, e.g. "Request body fields". */
  label: string
  /** Text of the add button. */
  addLabel?: string
  /** False drops the "No fields defined yet." line — for a list that is optional by nature. */
  showEmptyText?: boolean
}

function toCreatePayload(form: FieldForm): CreateFieldPayload {
  return {
    name: form.name.trim(),
    type: form.type,
    required: form.required,
    nullable: form.nullable,
    default_value: form.default_value.trim() || null,
    example: form.example.trim() || null,
    description: form.description.trim() || null,
    enum_values: form.type === 'enum'
      ? form.enum_values_text.split(',').map((v) => v.trim()).filter(Boolean)
      : null,
  }
}

export function FieldTable({
  fields,
  isLoading,
  canEdit,
  onCreateBatch,
  onUpdate,
  onDelete,
  isCreating,
  isPending,
  shadowedNames,
  highlightFieldName,
  environments,
  side,
  label,
  addLabel = 'Add field',
  showEmptyText = true,
}: FieldTableProps) {
  // Every pending row stays visible and independently editable until "Save Fields"
  // submits all of them together — replaces the old one-row-at-a-time flow where
  // "Add field" collapsed after each field, forcing a full network round trip and a
  // re-click on a relocated "Add field" button before the next one could be typed.
  const [pendingRows, setPendingRows] = useState<PendingRow[]>([])
  // Escape or Cancel removes the last pending row and its focused input with it; focus goes back to Add.
  const addButtonRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(pendingRows.length > 0, addButtonRef)

  function addPendingRow() {
    setPendingRows((rows) => [...rows, { id: crypto.randomUUID(), form: defaultForm() }])
  }

  function updatePendingRow(id: string, patch: Partial<FieldForm>) {
    setPendingRows((rows) => rows.map((r) => (r.id === id ? { ...r, form: { ...r.form, ...patch } } : r)))
  }

  function removePendingRow(id: string) {
    setPendingRows((rows) => rows.filter((r) => r.id !== id))
  }

  const comparison = useMemo(() => compareFields(fields ?? [], environments ?? null), [fields, environments])

  const validPendingCount = pendingRows.filter((r) => r.form.name.trim()).length
  const hasFields = !!fields && fields.length > 0

  function handleSaveAll() {
    const payloads = pendingRows.filter((r) => r.form.name.trim()).map((r) => toCreatePayload(r.form))
    if (payloads.length === 0) return
    onCreateBatch(payloads)
    setPendingRows([])
  }

  // Fields are shared across endpoints/workflows with no undo on deletion, so this gets
  // the same Undo-toast pattern as FolderRow's move-undo (2026-08-20 UX audit P1-5
  // remainder). `onCreateBatch`/`onDelete` are the same mutations Save Fields and the
  // delete confirm already call — recreate uses the deleted field's own values. The toast
  // fires from `onDelete`'s success callback, not optimistically, so a failed delete never
  // shows a false "Deleted" toast with an Undo that would recreate a field never removed.
  function handleDelete(field: Field) {
    onDelete(field.id, () => {
      toast.success(`Deleted field "${field.name}"`, {
        action: {
          label: 'Undo',
          onClick: () =>
            onCreateBatch([{
              name: field.name,
              type: field.type,
              required: field.required,
              nullable: field.nullable,
              default_value: field.default_value,
              example: field.example,
              description: field.description,
              enum_values: field.enum_values,
              resource_id: field.resource_id,
            }]),
        },
      })
    })
  }

  return (
    <div className="@container flex flex-col gap-0.5">
      {/* Loading */}
      {isLoading && (
        <div className="flex flex-col gap-1 px-2 py-1">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-6 w-3/5" />
        </div>
      )}

      {/* Empty state — one muted line, no column header over nothing. */}
      {!isLoading && !hasFields && pendingRows.length === 0 && showEmptyText && (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">No fields defined yet.</p>
      )}

      {/* Field rows */}
      {!isLoading && hasFields && (
        <div role="table" aria-label={label} className="flex flex-col gap-px">
          <div
            role="row"
            className={cn(FIELD_ROW_GRID, 'h-6 px-2 text-[11px] font-medium text-muted-foreground border-b border-border/50 mb-0.5')}
          >
            <span role="columnheader">Field</span>
            <span role="columnheader">Type</span>
            <span role="columnheader"><span className="sr-only">Presence</span></span>
            <span role="columnheader" className={FIELD_DETAILS_HEADER}>Details</span>
            <span role="columnheader"><span className="sr-only">Actions</span></span>
          </div>
          {fields!.map((field) => (
            <FieldRow
              key={field.id}
              field={field}
              canEdit={canEdit}
              onUpdate={onUpdate}
              onDelete={() => handleDelete(field)}
              isPending={isPending}
              isShadowing={shadowedNames?.has(field.name) ?? false}
              isHighlighted={!!highlightFieldName && field.name === highlightFieldName}
              environmentNote={comparison.notes.get(field.name)}
              side={side}
            />
          ))}
        </div>
      )}

      {!isLoading && <AlsoOnEnvironments groups={comparison.alsoOn} />}

      {/* Pending new-field rows — as many as the user has added, all still editable */}
      {canEdit && pendingRows.map((row, index) => (
        <NewFieldRow
          key={row.id}
          rowId={row.id}
          form={row.form}
          onChange={(patch) => updatePendingRow(row.id, patch)}
          onRemove={() => removePendingRow(row.id)}
          onSubmit={handleSaveAll}
          isPending={isCreating}
          autoFocus={index === pendingRows.length - 1}
        />
      ))}

      {/* Add / Save controls */}
      {canEdit && (
        <div className="pt-1 flex items-center gap-2">
          <Button
            ref={addButtonRef}
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            onClick={addPendingRow}
            disabled={isLoading || isPending || isCreating}
            focusableWhenDisabled
          >
            <Plus size={12} />
            {addLabel}
          </Button>
          {pendingRows.length > 0 && (
            <>
              <Button
                size="sm"
                className="h-7 px-3 text-xs"
                onClick={handleSaveAll}
                disabled={isCreating || validPendingCount === 0}
              >
                {isCreating
                  ? 'Saving…'
                  : validPendingCount === 0
                    ? 'Save fields'
                    : `Save ${validPendingCount} field${validPendingCount === 1 ? '' : 's'}`}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setPendingRows([])}
                disabled={isCreating}
              >
                Cancel all
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
