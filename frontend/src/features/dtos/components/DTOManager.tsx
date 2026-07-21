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
  useCreateFieldForDTO,
  useUpdateField,
  useDeleteField,
} from '@/features/fields/queries/useFieldMutations'

interface DTOManagerProps {
  endpointId: string
  tabId: string
  canEdit: boolean
  /** Suppresses this component's own empty state — used when ContractView already
   *  shows a combined guided empty state covering both DTO and Resource. */
  hideEmptyState?: boolean
}

export function DTOManager({ endpointId, tabId, canEdit, hideEmptyState }: DTOManagerProps) {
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
          <p className="text-[10px] text-muted-foreground/60">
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
  return <DTOEditor endpointId={endpointId} dtoId={dto.id} description={dto.description} bodySource={body} canEdit={canEdit} />
}

// ── DTOEditor ─────────────────────────────────────────────────────────────────
// Extracted so it only mounts after we know the DTO exists, keeping hook calls stable.

interface DTOEditorProps {
  endpointId: string
  dtoId: string
  description: string | null
  bodySource: string
  canEdit: boolean
}

function DTOEditor({ endpointId, dtoId, description, bodySource, canEdit }: DTOEditorProps) {
  const [descInput, setDescInput] = useState(description ?? '')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)

  // Keep input in sync if the parent re-renders with fresh data (e.g., after cache invalidation)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDescInput(description ?? '')
  }, [description])

  const updateDTO = useUpdateDTO(endpointId, dtoId)
  const deleteDTO = useDeleteDTO(endpointId, dtoId)

  const { data: fields, isLoading: fieldsLoading } = useFieldListForDTO(dtoId)
  const invalidateKey = fieldListForDTOQueryKey(dtoId)
  const createField = useCreateFieldForDTO(dtoId)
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

    <div className="flex flex-col gap-4 p-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            Request Schema (DTO)
          </span>
          <span className="text-[11px] text-muted-foreground/70">
            What your API expects in the body — used to catch bad requests before you send them.
          </span>
        </div>
        {canEdit && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[10px] text-muted-foreground hover:text-red-400"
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
              onClick={() => updateDTO.mutate({ description: descInput.trim() || null })}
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
          onCreate={(payload) => createField.mutate(payload)}
          onUpdate={(id, payload) => updateField.mutate({ id, payload })}
          onDelete={(id) => deleteField.mutate(id)}
          isCreating={createField.isPending}
          isPending={updateField.isPending || deleteField.isPending}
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
