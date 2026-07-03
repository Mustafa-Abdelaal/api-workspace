import { useState, useEffect } from 'react'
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
}

export function DTOManager({ endpointId }: DTOManagerProps) {
  const { data: dto, isLoading } = useDTOQuery(endpointId)

  const createDTO = useCreateDTO(endpointId)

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
    return (
      <div className="flex flex-col items-start gap-3 p-4">
        <p className="text-xs text-muted-foreground">
          No request schema defined for this endpoint.
        </p>
        <Button
          size="sm"
          className="h-7 px-3 text-xs"
          onClick={() => createDTO.mutate({})}
          disabled={createDTO.isPending}
        >
          {createDTO.isPending ? 'Creating…' : 'Create Schema'}
        </Button>
        {createDTO.isError && (
          <p className="text-xs text-red-400" role="alert">Failed to create schema.</p>
        )}
      </div>
    )
  }

  // DTO exists — render the full editor
  return <DTOEditor endpointId={endpointId} dtoId={dto.id} description={dto.description} />
}

// ── DTOEditor ─────────────────────────────────────────────────────────────────
// Extracted so it only mounts after we know the DTO exists, keeping hook calls stable.

interface DTOEditorProps {
  endpointId: string
  dtoId: string
  description: string | null
}

function DTOEditor({ endpointId, dtoId, description }: DTOEditorProps) {
  const [descInput, setDescInput] = useState(description ?? '')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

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
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          Request Schema (DTO)
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-[10px] text-muted-foreground hover:text-red-400"
          onClick={() => setDeleteDialogOpen(true)}
        >
          Delete Schema
        </Button>
      </div>

      {/* Description */}
      <div className="flex items-center gap-2">
        <Label htmlFor="dto-description" className="text-xs text-muted-foreground shrink-0">
          Description
        </Label>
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
      </div>

      {/* Fields */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
          Fields
        </span>
        <FieldTable
          fields={fields}
          isLoading={fieldsLoading}
          onCreate={(payload) => createField.mutate(payload)}
          onUpdate={(id, payload) => updateField.mutate({ id, payload })}
          onDelete={(id) => deleteField.mutate(id)}
          isCreating={createField.isPending}
          isPending={updateField.isPending || deleteField.isPending}
        />
      </div>
    </div>
    </>
  )
}
