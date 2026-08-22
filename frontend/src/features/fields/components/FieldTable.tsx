import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FieldRow } from './FieldRow'
import { NewFieldRow } from './NewFieldRow'
import type { Field, CreateFieldPayload, UpdateFieldPayload } from '@/types/field'

interface FieldTableProps {
  fields: Field[] | undefined
  isLoading: boolean
  canEdit: boolean
  onCreate: (payload: CreateFieldPayload) => void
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
}

export function FieldTable({
  fields,
  isLoading,
  canEdit,
  onCreate,
  onUpdate,
  onDelete,
  isCreating,
  isPending,
  shadowedNames,
  highlightFieldName,
}: FieldTableProps) {
  const [isAddingNew, setIsAddingNew] = useState(false)

  function handleCreate(payload: CreateFieldPayload) {
    onCreate(payload)
    setIsAddingNew(false)
  }

  // Fields are shared across endpoints/workflows with no undo on deletion, so this gets
  // the same Undo-toast pattern as FolderRow's move-undo (2026-08-20 UX audit P1-5
  // remainder). `onCreate`/`onDelete` are the same mutations the Add-field button and
  // delete confirm already call — recreate uses the deleted field's own values. The toast
  // fires from `onDelete`'s success callback, not optimistically, so a failed delete never
  // shows a false "Deleted" toast with an Undo that would recreate a field never removed.
  function handleDelete(field: Field) {
    onDelete(field.id, () => {
      toast.success(`Deleted field "${field.name}"`, {
        action: {
          label: 'Undo',
          onClick: () =>
            onCreate({
              name: field.name,
              type: field.type,
              required: field.required,
              nullable: field.nullable,
              default_value: field.default_value,
              example: field.example,
              enum_values: field.enum_values,
              resource_id: field.resource_id,
            }),
        },
      })
    })
  }

  return (
    <div className="flex flex-col gap-0.5">
      {/* Column header */}
      <div className="flex items-center gap-2 px-2 py-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide border-b border-border/50">
        <span className="w-32 shrink-0">Name</span>
        <span className="w-16 shrink-0">Type</span>
        <span className="w-8 text-center shrink-0">Req</span>
        <span className="w-8 text-center shrink-0">Null</span>
        <span className="flex-1">Default</span>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex flex-col gap-1 px-2 py-1">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-6 w-3/5" />
        </div>
      )}

      {/* Empty state */}
      {!isLoading && (!fields || fields.length === 0) && !isAddingNew && (
        <p className="px-2 py-2 text-xs text-muted-foreground">No fields defined yet.</p>
      )}

      {/* Field rows */}
      {!isLoading &&
        fields?.map((field) => (
          <FieldRow
            key={field.id}
            field={field}
            canEdit={canEdit}
            onUpdate={onUpdate}
            onDelete={() => handleDelete(field)}
            isPending={isPending}
            isShadowing={shadowedNames?.has(field.name) ?? false}
            isHighlighted={!!highlightFieldName && field.name === highlightFieldName}
          />
        ))}

      {/* New-field row */}
      {canEdit && isAddingNew && (
        <NewFieldRow
          onCreate={handleCreate}
          onCancel={() => setIsAddingNew(false)}
          isPending={isCreating}
        />
      )}

      {/* Add button */}
      {canEdit && !isAddingNew && (
        <div className="px-2 pt-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            onClick={() => setIsAddingNew(true)}
            disabled={isLoading || isPending}
          >
            <Plus size={11} />
            Add field
          </Button>
        </div>
      )}
    </div>
  )
}
