import { useState, useEffect } from 'react'
import { ApiError } from '@/lib/api'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ManagedBySyncNotice } from '@/components/ManagedBySyncNotice'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FieldTable } from '@/features/fields/components/FieldTable'
import { InheritanceMatrix } from './InheritanceMatrix'
import { ResourceContractTree } from './ResourceContractTree'
import { useUpdateResource } from '@/features/resources/queries/useResourceMutations'
import {
  useFieldListForResource,
  fieldListForResourceQueryKey,
} from '@/features/fields/queries/useFieldList'
import {
  useCreateBatchFieldsForResource,
  useUpdateField,
  useDeleteField,
} from '@/features/fields/queries/useFieldMutations'
import { getEligibleParentResources } from '@/lib/resourceHierarchy'
import type { Resource } from '@/types/resource'

interface ResourceFieldManagerProps {
  resource: Resource
  /** All resources in the project — used for parent selector + InheritanceMatrix lookup. */
  allResources: Resource[]
  projectId: string
  canEdit: boolean
  /** Source-managed (ADR 038 §2) and the viewer may edit the project: shows why the editors are
   *  read-only. Pass `canEdit` false with it; `canEdit || managed` is then the project edit right. */
  managed?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Field name to scroll to and highlight on open — set when arriving from a specific
   *  response field's "View in contract" action rather than the Resources sidebar. */
  highlightFieldName?: string | null
}

interface MetaForm {
  name: string
  description: string
  parent_id: string
}

function defaultMeta(resource: Resource): MetaForm {
  return {
    name:        resource.name,
    description: resource.description ?? '',
    parent_id:   resource.parent_id ?? '',
  }
}

export function ResourceFieldManager({
  resource,
  allResources,
  projectId,
  canEdit,
  managed = false,
  open,
  onOpenChange,
  highlightFieldName,
}: ResourceFieldManagerProps) {
  const [meta, setMeta] = useState<MetaForm>(() => defaultMeta(resource))
  const [showDiscardDialog, setShowDiscardDialog] = useState(false)

  // Re-sync form when dialog opens with a different resource
  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMeta(defaultMeta(resource))
    }
  }, [open, resource])

  const updateResource = useUpdateResource(projectId)

  const { data: fields, isLoading: fieldsLoading } = useFieldListForResource(resource.id)
  const invalidateKey = fieldListForResourceQueryKey(resource.id)
  const createBatchFields = useCreateBatchFieldsForResource(resource.id)
  const updateField = useUpdateField(invalidateKey)
  const deleteField = useDeleteField(invalidateKey)

  // Field-shadowing detection (2026-08-20 UX audit P2-5) — a field name defined both
  // here and on the parent is a silent ambiguity in a product whose whole premise is
  // contract clarity, so both tables flag it. Shares `InheritanceMatrix`'s own query
  // (same query key — TanStack dedupes, no extra request) rather than lifting its
  // fetch up and threading the result down as a prop-only concern.
  const { data: inheritedFields } = useFieldListForResource(resource.parent_id)
  const ownFieldNames = new Set((fields ?? []).map((f) => f.name))
  const inheritedFieldNames = new Set((inheritedFields ?? []).map((f) => f.name))

  const metaIsDirty =
    meta.name !== resource.name ||
    meta.description !== (resource.description ?? '') ||
    meta.parent_id !== (resource.parent_id ?? '')

  const saveMetaError = updateResource.isError
    ? updateResource.error instanceof ApiError
      ? (updateResource.error.payload.errors?.name?.[0] ?? updateResource.error.payload.message)
      : 'An unexpected error occurred'
    : null

  function handleSaveMeta() {
    if (!meta.name.trim()) return
    updateResource.mutate({
      id: resource.id,
      payload: {
        name:        meta.name.trim(),
        description: meta.description.trim() || null,
        parent_id:   meta.parent_id || null,
      },
    })
  }

  // Eligible parents: exclude the current resource (no self-reference) and any
  // resource that already has its own parent (single-level inheritance, ResourceService.php)
  const parentOptions = getEligibleParentResources(allResources, resource.id)

  const hasNestedResourceField = (fields ?? []).some((f) => !!f.resource_id)

  // Escape/backdrop/X would otherwise discard unsaved name/description/parent
  // edits with no warning, even though metaIsDirty already tracks exactly this.
  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen && metaIsDirty) {
      setShowDiscardDialog(true)
      return
    }
    onOpenChange(nextOpen)
  }

  function handleConfirmDiscard() {
    setShowDiscardDialog(false)
    onOpenChange(false)
  }

  return (
    <>
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto [--field-header-bg:var(--popover)]" resizable maximizable>
        <DialogHeader>
          <DialogTitle className="text-sm font-medium font-mono">
            {resource.name}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-5 pt-1">
          {managed && (
            <ManagedBySyncNotice>
              Every push writes this Resource&apos;s name, description, parent and fields from the code,
              so they&apos;re read-only here. Change them in the code and the next push brings them in.
            </ManagedBySyncNotice>
          )}
          {/* ── Meta editor ───────────────────────────────────────────────── */}
          {!canEdit ? (
            <div className="flex flex-col gap-1 text-xs text-muted-foreground">
              {resource.description && <p>{resource.description}</p>}
              {parentOptions.find((r) => r.id === resource.parent_id) && (
                <p>Parent: {parentOptions.find((r) => r.id === resource.parent_id)?.name}</p>
              )}
            </div>
          ) : (
          <div className="flex flex-col gap-3">
            <div className="flex gap-2 items-end">
              <div className="flex flex-col gap-1.5 flex-1">
                <Label htmlFor="res-name" className="text-xs text-muted-foreground">
                  Resource name
                </Label>
                <Input
                  id="res-name"
                  className="h-7 text-xs"
                  value={meta.name}
                  onChange={(e) => setMeta((s) => ({ ...s, name: e.target.value }))}
                  disabled={updateResource.isPending}
                />
              </div>
              <div className="flex flex-col gap-1.5 flex-1">
                <Label htmlFor="res-description" className="text-xs text-muted-foreground">
                  Description
                </Label>
                <Input
                  id="res-description"
                  className="h-7 text-xs"
                  value={meta.description}
                  onChange={(e) => setMeta((s) => ({ ...s, description: e.target.value }))}
                  disabled={updateResource.isPending}
                />
              </div>
            </div>

            <div className="flex gap-2 items-end">
              <div className="flex flex-col gap-1.5 w-48">
                <Label className="text-xs text-muted-foreground">
                  Parent resource
                </Label>
                <Select
                  value={meta.parent_id}
                  onValueChange={(v) => setMeta((s) => ({ ...s, parent_id: v === '__none__' ? '' : (v ?? '') }))}
                >
                  <SelectTrigger size="sm" className="h-7 text-xs" aria-label="Parent resource">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      None
                    </SelectItem>
                    {parentOptions.map((r) => (
                      <SelectItem key={r.id} value={r.id} className="text-xs font-mono">
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                size="sm"
                className="h-7 px-3 text-xs"
                onClick={handleSaveMeta}
                disabled={updateResource.isPending || !metaIsDirty || !meta.name.trim()}
              >
                {updateResource.isPending ? 'Saving…' : 'Save'}
              </Button>
            </div>

            {saveMetaError && (
              <p className="text-xs text-red-600 dark:text-red-400 leading-tight" role="alert">
                {saveMetaError}
              </p>
            )}
          </div>
          )}

          {/* ── Own fields ────────────────────────────────────────────────── */}
          <div className="flex flex-col gap-2">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              Own Fields
            </span>
            <FieldTable
              fields={fields}
              isLoading={fieldsLoading}
              canEdit={canEdit}
              onCreateBatch={(payloads) => createBatchFields.mutate(payloads)}
              onUpdate={(id, payload) => updateField.mutate({ id, payload })}
              onDelete={(id, onSuccess) => deleteField.mutate(id, { onSuccess })}
              isCreating={createBatchFields.isPending}
              isPending={updateField.isPending || deleteField.isPending}
              shadowedNames={inheritedFieldNames}
              highlightFieldName={highlightFieldName}
              side="response"
              label="Resource fields"
            />
          </div>

          {/* ── Inherited fields ──────────────────────────────────────────── */}
          <InheritanceMatrix resource={resource} allResources={allResources} ownFieldNames={ownFieldNames} />

          {/* ── Nested resource shapes ───────────────────────────────────────
              Only shown once a field actually links to another resource — otherwise
              this would just duplicate the flat Own Fields table above. */}
          {hasNestedResourceField && (
            <div className="flex flex-col gap-2">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Nested Shapes
              </span>
              <p className="text-[10px] text-muted-foreground -mt-1">
                Fields linked to another resource expand in place to show its own shape.
              </p>
              <ResourceContractTree resourceId={resource.id} allResources={allResources} canEditResources={canEdit || managed} />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
    <AlertDialog open={showDiscardDialog} onOpenChange={setShowDiscardDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard changes</AlertDialogTitle>
          <AlertDialogDescription>
            Discard unsaved changes to this resource?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setShowDiscardDialog(false)}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={handleConfirmDiscard}
          >
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  )
}
