import { useState } from 'react'
import { Layers, Plus, Pencil, Trash2 } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useDeleteResource } from '@/features/resources/queries/useResourceMutations'
import { ResourceFormModal } from './ResourceFormModal'
import { ResourceFieldManager } from './ResourceFieldManager'
import type { Resource } from '@/types/resource'

interface ResourcePanelProps {
  projectId: string
  canEdit: boolean
}

export function ResourcePanel({ projectId, canEdit }: ResourcePanelProps) {
  const { data: resources, isLoading, isError } = useResourceList(projectId)

  const deleteResource = useDeleteResource(projectId)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingResource, setEditingResource] = useState<Resource | undefined>(undefined)
  const [fieldManagerResource, setFieldManagerResource] = useState<Resource | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  function handleOpenCreate() {
    setEditingResource(undefined)
    setIsFormOpen(true)
  }

  function handleOpenEdit(resource: Resource) {
    setEditingResource(resource)
    setIsFormOpen(true)
  }

  function handleDeleteConfirm(id: string) {
    deleteResource.mutate(id, {
      onSettled: () => setDeletingId(null),
    })
  }

  return (
    <div className="flex flex-col">
      {/* Section header */}
      <div className="h-7 px-2 flex items-center justify-between shrink-0 border-t border-border/50 mt-1">
        <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          <Layers size={11} />
          Resources
        </span>
        {canEdit && (
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={handleOpenCreate}
            aria-label="New resource"
            title="New resource"
          >
            <Plus size={13} />
          </button>
        )}
      </div>

      {/* List */}
      <div className="px-1 space-y-0.5">
        {isLoading && (
          <>
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-4/5" />
          </>
        )}

        {isError && (
          <p className="px-2 py-1 text-xs text-muted-foreground">Failed to load resources.</p>
        )}

        {!isLoading && !isError && resources?.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground/60">No resources yet.</p>
        )}

        {!isLoading &&
          !isError &&
          resources?.map((resource) => {
            if (deletingId === resource.id) {
              return (
                <ResourceDeleteConfirm
                  key={resource.id}
                  resourceName={resource.name}
                  isPending={deleteResource.isPending}
                  onConfirm={() => handleDeleteConfirm(resource.id)}
                  onCancel={() => setDeletingId(null)}
                />
              )
            }
            return (
              <ResourceRow
                key={resource.id}
                resource={resource}
                allResources={resources}
                canEdit={canEdit}
                onOpen={() => setFieldManagerResource(resource)}
                onEdit={() => handleOpenEdit(resource)}
                onDelete={() => setDeletingId(resource.id)}
              />
            )
          })}
      </div>

      {/* Create / Edit modal — list auto-updates via TanStack Query cache invalidation */}
      <ResourceFormModal
        projectId={projectId}
        resource={editingResource}
        allResources={resources ?? []}
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
      />

      {/* Field manager dialog */}
      {fieldManagerResource && (
        <ResourceFieldManager
          resource={fieldManagerResource}
          allResources={resources ?? []}
          projectId={projectId}
          canEdit={canEdit}
          open={!!fieldManagerResource}
          onOpenChange={(open) => { if (!open) setFieldManagerResource(null) }}
        />
      )}
    </div>
  )
}

// ── ResourceRow ───────────────────────────────────────────────────────────────

interface ResourceRowProps {
  resource: Resource
  allResources: Resource[]
  canEdit: boolean
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}

function ResourceRow({ resource, allResources, canEdit, onOpen, onEdit, onDelete }: ResourceRowProps) {
  const parent = allResources.find((r) => r.id === resource.parent_id)

  return (
    <div
      role="button"
      tabIndex={0}
      className="h-7 px-2 flex items-center gap-1 rounded-sm text-xs cursor-pointer group hover:bg-accent hover:text-accent-foreground"
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen()}
      aria-label={`Open resource ${resource.name}`}
    >
      <span className="flex-1 truncate font-mono text-foreground/90">{resource.name}</span>
      {parent && (
        <span className="text-[10px] text-muted-foreground/60 truncate max-w-20">
          ↳ {parent.name}
        </span>
      )}
      {canEdit && (
        <span className="hidden group-hover:flex items-center gap-0.5 shrink-0">
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); onEdit() }}
            aria-label={`Edit resource ${resource.name}`}
          >
            <Pencil size={11} />
          </button>
          <button
            className="text-muted-foreground hover:text-red-400 p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); onDelete() }}
            aria-label={`Delete resource ${resource.name}`}
          >
            <Trash2 size={11} />
          </button>
        </span>
      )}
    </div>
  )
}

// ── ResourceDeleteConfirm ─────────────────────────────────────────────────────

interface ResourceDeleteConfirmProps {
  resourceName: string
  isPending: boolean
  onConfirm: () => void
  onCancel: () => void
}

function ResourceDeleteConfirm({
  resourceName,
  isPending,
  onConfirm,
  onCancel,
}: ResourceDeleteConfirmProps) {
  return (
    <div className="px-2 py-1 flex items-center gap-2 text-xs rounded-sm bg-destructive/10">
      <span className="flex-1 text-muted-foreground truncate">
        Delete <span className="text-foreground font-mono">{resourceName}</span>?
      </span>
      <Button
        variant="destructive"
        size="sm"
        className="h-6 px-2 text-[10px]"
        onClick={onConfirm}
        disabled={isPending}
      >
        {isPending ? '…' : 'Delete'}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-[10px]"
        onClick={onCancel}
        disabled={isPending}
      >
        Cancel
      </Button>
    </div>
  )
}
