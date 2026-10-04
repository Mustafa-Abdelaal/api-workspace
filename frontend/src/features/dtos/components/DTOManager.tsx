import { useState, useEffect } from 'react'
import { FileCode2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { FieldTable } from '@/features/fields/components/FieldTable'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useCreateDTO, useUpdateDTO, useDeleteDTO } from '@/features/dtos/queries/useDTOMutations'
import { GenerateDTODialog } from './GenerateDTODialog'
import { useUIStore } from '@/lib/store'
import {
  useFieldListForDTO,
  fieldListForDTOQueryKey,
} from '@/features/fields/queries/useFieldList'
import {
  useCreateBatchFieldsForDTO,
  useUpdateField,
  useDeleteField,
} from '@/features/fields/queries/useFieldMutations'
import type { DTOConsumerEndpoint } from '@/types/dto'
import type { FieldComparison } from '@/lib/sourceFieldDiff'

interface DTOManagerProps {
  endpointId: string
  tabId: string
  canEdit: boolean
  /** Suppresses this component's own empty state — used when ContractView already
   *  shows a combined guided empty state covering both DTO and Resource. */
  hideEmptyState?: boolean
  /** Request fields as each Source Sync environment has them (ADR 031 §7). */
  environments?: FieldComparison | null
}

export function DTOManager({ endpointId, tabId, canEdit, hideEmptyState, environments }: DTOManagerProps) {
  const { data: dto, isLoading } = useDTOQuery(endpointId)
  const body = useUIStore((s) => s.requestDrafts[tabId]?.body ?? '')

  const createDTO = useCreateDTO(endpointId)
  const [generateOpen, setGenerateOpen] = useState(false)

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  if (!dto) {
    if (hideEmptyState) return null

    if (!canEdit) {
      return (
        <div className="flex flex-col items-start gap-2 p-4">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
            <FileCode2 size={10} />
            Request Schema
          </span>
          <p className="text-[11px] text-muted-foreground/80 leading-relaxed -mt-1">
            No request schema defined yet.
          </p>
        </div>
      )
    }

    return (
      <div className="flex flex-col items-start gap-2 p-4">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
          <FileCode2 size={10} />
          Request Schema
        </span>
        <p className="text-[11px] text-muted-foreground/80 leading-relaxed -mt-1">
          What your API expects in the body — used to catch bad requests before you send them.
        </p>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => setGenerateOpen(true)}
            disabled={!body.trim()}
          >
            Generate from body
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-3 text-xs text-muted-foreground"
            onClick={() => createDTO.mutate({})}
            disabled={createDTO.isPending}
          >
            {createDTO.isPending ? 'Creating…' : 'Start blank'}
          </Button>
        </div>
        {!body.trim() && (
          <p className="text-[10px] text-muted-foreground">
            Add a request body in the Run tab to generate from it.
          </p>
        )}
        {createDTO.isError && (
          <p className="text-xs text-red-600 dark:text-red-400" role="alert">Failed to create schema.</p>
        )}

        <GenerateDTODialog
          open={generateOpen}
          onClose={() => setGenerateOpen(false)}
          endpointId={endpointId}
          bodySource={body}
        />
      </div>
    )
  }

  // DTO exists — render the full editor
  return (
    <DTOEditor
      endpointId={endpointId}
      dtoId={dto.id}
      description={dto.description}
      bodySource={body}
      canEdit={canEdit}
      usedByCount={dto.used_by_count}
      usedBy={dto.used_by}
      environments={environments}
    />
  )
}

// ── DTOEditor ─────────────────────────────────────────────────────────────────
// Extracted so it only mounts after we know the DTO exists, keeping hook calls stable.

interface DTOEditorProps {
  endpointId: string
  dtoId: string
  description: string | null
  bodySource: string
  canEdit: boolean
  usedByCount: number | null
  usedBy: DTOConsumerEndpoint[] | null
  environments?: FieldComparison | null
}

function DTOEditor({ endpointId, dtoId, description, bodySource, canEdit, usedByCount, usedBy, environments }: DTOEditorProps) {
  const [descInput, setDescInput] = useState(description ?? '')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)

  const isShared = (usedByCount ?? 0) > 1
  function confirmIfShared(action: () => void) {
    if (isShared) {
      setPendingAction(() => action)
    } else {
      action()
    }
  }

  // Keep input in sync if the parent re-renders with fresh data (e.g., after cache invalidation)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDescInput(description ?? '')
  }, [description])

  const updateDTO = useUpdateDTO(endpointId, dtoId)
  const deleteDTO = useDeleteDTO(endpointId, dtoId)

  const { data: fields, isLoading: fieldsLoading } = useFieldListForDTO(dtoId)
  const invalidateKey = fieldListForDTOQueryKey(dtoId)
  const createBatchFields = useCreateBatchFieldsForDTO(dtoId)
  const updateField = useUpdateField(invalidateKey)
  const deleteField = useDeleteField(invalidateKey)

  const hasNoFields = !fieldsLoading && (!fields || fields.length === 0)

  return (
    <>
    <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete schema</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete the request schema and all its fields. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setDeleteDialogOpen(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => deleteDTO.mutate()}
            disabled={deleteDTO.isPending}
          >
            {deleteDTO.isPending ? 'Deleting…' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog open={pendingAction !== null} onOpenChange={(open) => { if (!open) setPendingAction(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>This schema is used elsewhere</AlertDialogTitle>
          <AlertDialogDescription>
            This request schema is used by {usedByCount} endpoints. Saving this change will affect all of
            them:
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="flex flex-col gap-1 max-h-40 overflow-y-auto text-xs text-muted-foreground font-mono">
          {(usedBy ?? []).map((e) => (
            <li key={e.id}>
              {e.method} {e.path}
              {e.name ? ` — ${e.name}` : ''}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPendingAction(null)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              pendingAction?.()
              setPendingAction(null)
            }}
          >
            Save anyway
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <div className="flex flex-col gap-4 p-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            Request Schema (DTO)
          </span>
          <span className="text-[11px] text-muted-foreground">
            What your API expects in the body — used to catch bad requests before you send them.
          </span>
        </div>
        {canEdit && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[10px] text-muted-foreground hover:text-red-700 dark:hover:text-red-400"
            onClick={() => setDeleteDialogOpen(true)}
          >
            Delete Schema
          </Button>
        )}
      </div>

      {/* Description */}
      <div className="flex items-center gap-2">
        <Label htmlFor="dto-description" className="text-xs text-muted-foreground shrink-0">
          Description
        </Label>
        {canEdit ? (
          <>
            <Input
              id="dto-description"
              className="h-7 text-xs flex-1"
              value={descInput}
              onChange={(e) => setDescInput(e.target.value)}
              placeholder="Describe the request payload…"
              disabled={updateDTO.isPending}
              aria-label="DTO description"
            />
            <Button
              size="sm"
              className="h-7 px-3 text-xs shrink-0"
              onClick={() =>
                confirmIfShared(() => updateDTO.mutate({ description: descInput.trim() || null }))
              }
              disabled={updateDTO.isPending || descInput === (description ?? '')}
            >
              {updateDTO.isPending ? 'Saving…' : 'Save'}
            </Button>
          </>
        ) : (
          <span className="text-xs text-muted-foreground flex-1 truncate">
            {description || 'No description'}
          </span>
        )}
      </div>

      {/* Fields */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
            Fields{hasNoFields ? ' — started, no fields yet' : ''}
          </span>
          {canEdit && hasNoFields && bodySource.trim() && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[10px] text-muted-foreground hover:text-foreground"
              onClick={() => setGenerateOpen(true)}
            >
              Generate from body
            </Button>
          )}
        </div>
        <FieldTable
          fields={fields}
          isLoading={fieldsLoading}
          canEdit={canEdit}
          onCreateBatch={(payloads) => confirmIfShared(() => createBatchFields.mutate(payloads))}
          onUpdate={(id, payload) => confirmIfShared(() => updateField.mutate({ id, payload }))}
          onDelete={(id, onSuccess) => confirmIfShared(() => deleteField.mutate(id, { onSuccess }))}
          isCreating={createBatchFields.isPending}
          isPending={updateField.isPending || deleteField.isPending}
          environments={environments}
          side="request"
          label="Request body fields"
        />
      </div>
    </div>

    <GenerateDTODialog
      open={generateOpen}
      onClose={() => setGenerateOpen(false)}
      endpointId={endpointId}
      existingDtoId={dtoId}
      bodySource={bodySource}
    />
    </>
  )
}
