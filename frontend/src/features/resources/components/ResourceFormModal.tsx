import { useEffect, useState } from 'react'
import { ApiError } from '@/lib/api'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
import {
  useCreateResource,
  useUpdateResource,
} from '@/features/resources/queries/useResourceMutations'
import { getEligibleParentResources } from '@/lib/resourceHierarchy'
import type { Resource } from '@/types/resource'

interface ResourceFormModalProps {
  projectId: string
  /** Undefined = create mode; provided = edit mode. */
  resource?: Resource
  /** All resources in the project — used for the parent selector. */
  allResources: Resource[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the saved resource after a successful create or update. Optional — cache invalidation keeps the list fresh regardless. */
  onSaved?: (resource: Resource) => void
}

interface FormState {
  name: string
  description: string
  parent_id: string
}

function defaultForm(resource?: Resource): FormState {
  return {
    name:        resource?.name ?? '',
    description: resource?.description ?? '',
    parent_id:   resource?.parent_id ?? '',
  }
}

export function ResourceFormModal({
  projectId,
  resource,
  allResources,
  open,
  onOpenChange,
  onSaved,
}: ResourceFormModalProps) {
  const isEditMode = !!resource
  const [form, setForm] = useState<FormState>(() => defaultForm(resource))

  const createResource = useCreateResource(projectId)
  const updateResource = useUpdateResource(projectId)

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm(defaultForm(resource))
      createResource.reset()
      updateResource.reset()
    }
    // stable mutation refs — safe to omit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resource])

  const mutation = isEditMode ? updateResource : createResource

  const errorMessage = mutation.isError
    ? mutation.error instanceof ApiError
      ? (mutation.error.payload.errors?.name?.[0] ?? mutation.error.payload.message)
      : 'An unexpected error occurred'
    : null

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmedName = form.name.trim()
    if (!trimmedName) return

    const payload = {
      name:        trimmedName,
      description: form.description.trim() || null,
      parent_id:   form.parent_id || null,
    }

    if (isEditMode && resource) {
      updateResource.mutate(
        { id: resource.id, payload },
        { onSuccess: (saved) => { onSaved?.(saved); onOpenChange(false) } },
      )
    } else {
      createResource.mutate(payload, {
        onSuccess: (saved) => { onSaved?.(saved); onOpenChange(false) },
      })
    }
  }

  // Parent options: exclude the resource being edited and any resource that
  // already has its own parent (single-level inheritance, ResourceService.php)
  const parentOptions = getEligibleParentResources(allResources, resource?.id)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {isEditMode ? 'Edit Resource' : 'New Resource'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="resource-name" className="text-xs text-muted-foreground">
              Resource name
            </Label>
            <Input
              id="resource-name"
              className="h-8 text-xs"
              placeholder="UserResource"
              value={form.name}
              onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
              disabled={mutation.isPending}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="resource-description" className="text-xs text-muted-foreground">
              Description
              <span className="ml-1 text-muted-foreground/60">(optional)</span>
            </Label>
            <Input
              id="resource-description"
              className="h-8 text-xs"
              placeholder="Represents a user in the system"
              value={form.description}
              onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
              disabled={mutation.isPending}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">
              Parent resource
              <span className="ml-1 text-muted-foreground/60">(optional)</span>
            </Label>
            <Select
              value={form.parent_id || '__none__'}
              onValueChange={(v) => setForm((s) => ({ ...s, parent_id: v === '__none__' ? '' : (v ?? '') }))}
            >
              <SelectTrigger className="h-8 text-xs" aria-label="Parent resource">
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

          {errorMessage && (
            <p className="text-xs text-red-600 dark:text-red-400 leading-tight" role="alert">
              {errorMessage}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-7 text-xs"
              disabled={mutation.isPending || !form.name.trim()}
            >
              {mutation.isPending ? 'Saving…' : isEditMode ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
