import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FieldTable } from '@/features/fields/components/FieldTable'
import { InheritanceMatrix } from './InheritanceMatrix'
import { useUpdateResource } from '@/features/resources/queries/useResourceMutations'
import {
  useFieldListForResource,
  fieldListForResourceQueryKey,
} from '@/features/fields/queries/useFieldList'
import {
  useCreateFieldForResource,
  useUpdateField,
  useDeleteField,
} from '@/features/fields/queries/useFieldMutations'
import type { Resource } from '@/types/resource'

interface ResourceFieldManagerProps {
  resource: Resource
  /** All resources in the project — used for parent selector + InheritanceMatrix lookup. */
  allResources: Resource[]
  projectId: string
  open: boolean
  onOpenChange: (open: boolean) => void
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
  open,
  onOpenChange,
}: ResourceFieldManagerProps) {
  const [meta, setMeta] = useState<MetaForm>(() => defaultMeta(resource))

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
  const createField = useCreateFieldForResource(resource.id)
  const updateField = useUpdateField(invalidateKey)
  const deleteField = useDeleteField(invalidateKey)

  const metaIsDirty =
    meta.name !== resource.name ||
    meta.description !== (resource.description ?? '') ||
    meta.parent_id !== (resource.parent_id ?? '')

  function handleSaveMeta() {
    updateResource.mutate({
      id: resource.id,
      payload: {
        name:        meta.name.trim() || resource.name,
        description: meta.description.trim() || null,
        parent_id:   meta.parent_id || null,
      },
    })
  }

  // Eligible parents: all resources in the project except the current one (no self-reference)
  const parentOptions = allResources.filter((r) => r.id !== resource.id)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium font-mono">
            {resource.name}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-5 pt-1">
          {/* ── Meta editor ───────────────────────────────────────────────── */}
          <div className="flex flex-col gap-3">
            <div className="flex gap-2 items-end">
              <div className="flex flex-col gap-1.5 flex-1">
                <Label htmlFor="res-name" className="text-xs text-muted-foreground">Name</Label>
                <Input
                  id="res-name"
                  className="h-7 text-xs"
                  value={meta.name}
                  onChange={(e) => setMeta((s) => ({ ...s, name: e.target.value }))}
                  disabled={updateResource.isPending}
                  aria-label="Resource name"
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
                  aria-label="Resource description"
                />
              </div>
            </div>

            <div className="flex gap-2 items-end">
              <div className="flex flex-col gap-1.5 w-48">
                <Label htmlFor="res-parent" className="text-xs text-muted-foreground">
                  Extends (parent)
                </Label>
                <Select
                  value={meta.parent_id}
                  onValueChange={(v) => setMeta((s) => ({ ...s, parent_id: v === '__none__' ? '' : v }))}
                >
                  <SelectTrigger id="res-parent" size="sm" className="h-7 text-xs" aria-label="Parent resource">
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
                disabled={updateResource.isPending || !metaIsDirty}
              >
                {updateResource.isPending ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>

          {/* ── Own fields ────────────────────────────────────────────────── */}
          <div className="flex flex-col gap-2">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              Own Fields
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

          {/* ── Inherited fields ──────────────────────────────────────────── */}
          <InheritanceMatrix resource={resource} allResources={allResources} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
