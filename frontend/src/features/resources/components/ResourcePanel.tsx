import { useId, useState } from 'react'
import { Layers, Plus, ChevronDown, ChevronRight, Trash2 } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useResourceList, useResourceUsages } from '@/features/resources/queries/useResourceList'
import { useDeleteResource } from '@/features/resources/queries/useResourceMutations'
import { ResourceFormModal } from './ResourceFormModal'
import { ResourceFieldManager } from './ResourceFieldManager'
import { useUIStore } from '@/lib/store'
import { useProjectHasIntegration } from '@/features/projects/queries/useProjectIntegrations'
import { fuzzyMatch } from '@/lib/fuzzyMatch'
import type { Resource } from '@/types/resource'

/** Above this many Resources the section starts collapsed, so an imported project's long list
 *  doesn't push the Workflows section out of the sidebar. */
export const RESOURCES_COLLAPSE_THRESHOLD = 20

interface ResourcePanelProps {
  projectId: string
  canEdit: boolean
}

export function ResourcePanel({ projectId, canEdit }: ResourcePanelProps) {
  const { data: resources, isLoading, isError } = useResourceList(projectId)
  // An imported Resource in a project with an integration is source-managed: sync writes its
  // name, description, parent and fields, so it's read-only here and has no Delete (ADR 038 §2).
  const projectSynced = useProjectHasIntegration(projectId)
  const isManaged = (resource: Resource) => projectSynced && !!resource.source

  const deleteResource = useDeleteResource(projectId)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const fieldManagerResourceId = useUIStore((s) => s.fieldManagerResourceId)
  const fieldManagerHighlightFieldName = useUIStore((s) => s.fieldManagerHighlightFieldName)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)
  const closeResourceFieldManager = useUIStore((s) => s.closeResourceFieldManager)
  const fieldManagerResource = fieldManagerResourceId
    ? (resources?.find((r) => r.id === fieldManagerResourceId) ?? null)
    : null
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const listId = useId()

  // The sidebar's endpoint filter (Ctrl+K) narrows this list too, by the same fuzzy name rule.
  const filterQuery = useUIStore((s) => s.sidebarFilterQueries[projectId] ?? '')
  const isFiltering = filterQuery.trim().length > 0
  const visibleResources = isFiltering
    ? (resources ?? []).filter((r) => fuzzyMatch(r.name, filterQuery))
    : (resources ?? [])
  const total = resources?.length ?? 0

  // Open by default up to the threshold; the user's own toggle wins for that project for as long as
  // the sidebar stays mounted (switching projects keeps each project's choice). A filter
  // opens the section the way it opens matching folders, and can still be collapsed while it's
  // active — tracked apart so clearing the filter restores the user's earlier choice.
  const [expandedChoices, setExpandedChoices] = useState<Record<string, boolean>>({})
  const [isCollapsedInSearch, setIsCollapsedInSearch] = useState(false)
  const [prevIsFiltering, setPrevIsFiltering] = useState(isFiltering)
  if (isFiltering !== prevIsFiltering) {
    setPrevIsFiltering(isFiltering)
    setIsCollapsedInSearch(false)
  }
  const isExpanded = isFiltering
    ? !isCollapsedInSearch
    : (expandedChoices[projectId] ?? total <= RESOURCES_COLLAPSE_THRESHOLD)

  function toggleExpanded() {
    if (isFiltering) setIsCollapsedInSearch((v) => !v)
    else setExpandedChoices((choices) => ({ ...choices, [projectId]: !isExpanded }))
  }

  function handleOpenCreate() {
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
        <button
          type="button"
          className="flex min-w-0 items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground uppercase tracking-wide hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={toggleExpanded}
          aria-expanded={isExpanded}
          aria-controls={listId}
        >
          {isExpanded ? <ChevronDown size={11} aria-hidden /> : <ChevronRight size={11} aria-hidden />}
          <Layers size={11} aria-hidden />
          Resources
          {!isLoading && !isError && total > 0 && (
            <span className="ml-0.5 normal-case tracking-normal font-normal tabular-nums">
              {isFiltering ? `${visibleResources.length} of ${total}` : total}
            </span>
          )}
        </button>
        {canEdit && (
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
            onClick={handleOpenCreate}
            aria-label="New resource"
            title="New resource"
          >
            <Plus size={13} />
          </button>
        )}
      </div>

      {/* List */}
      <div id={listId} hidden={!isExpanded} className="px-1 space-y-0.5">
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
          <p className="px-2 py-1 text-xs text-muted-foreground">No resources yet.</p>
        )}

        {!isLoading && !isError && total > 0 && visibleResources.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">No resources match &ldquo;{filterQuery}&rdquo;.</p>
        )}

        {!isLoading &&
          !isError &&
          resources &&
          visibleResources.map((resource) => {
            if (deletingId === resource.id) {
              return (
                <ResourceDeleteConfirm
                  key={resource.id}
                  resourceId={resource.id}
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
                canEdit={canEdit && !isManaged(resource)}
                managed={isManaged(resource)}
                onOpen={() => openResourceFieldManager(resource.id)}
                onDelete={() => setDeletingId(resource.id)}
              />
            )
          })}
      </div>

      {/* Create modal — list auto-updates via TanStack Query cache invalidation.
          Editing an existing resource happens by opening it (row click) into ResourceFieldManager below. */}
      <ResourceFormModal
        projectId={projectId}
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
          canEdit={canEdit && !isManaged(fieldManagerResource)}
          managed={canEdit && isManaged(fieldManagerResource)}
          open={!!fieldManagerResource}
          onOpenChange={(open) => { if (!open) closeResourceFieldManager() }}
          highlightFieldName={fieldManagerHighlightFieldName}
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
  /** Source-managed (ADR 038 §2): read-only and no Delete; the Open button's name says why. */
  managed: boolean
  onOpen: () => void
  onDelete: () => void
}

function ResourceRow({ resource, allResources, canEdit, managed, onOpen, onDelete }: ResourceRowProps) {
  const parent = allResources.find((r) => r.id === resource.parent_id)

  return (
    <div
      data-testid="resource-row"
      className="h-7 px-2 flex items-center gap-1 rounded-sm text-xs group hover:bg-accent hover:text-accent-foreground"
    >
      <button
        type="button"
        className="flex-1 min-w-0 flex items-center gap-1 text-left rounded-sm cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onOpen}
        aria-label={`Open resource ${resource.name}${managed ? ' (managed by sync)' : ''}`}
        title={
          managed
            ? 'View this resource’s contract (managed by sync: every push writes it from the code)'
            : canEdit ? 'View or edit this resource’s contract' : 'View this resource’s contract'
        }
      >
        <span className="flex-1 truncate font-mono text-foreground/90">{resource.name}</span>
        {parent && (
          <span className="text-[10px] text-muted-foreground truncate max-w-20">
            ↳ {parent.name}
          </span>
        )}
      </button>
      {canEdit && (
        <span className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 shrink-0">
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm"
            onClick={onDelete}
            aria-label={`Delete resource ${resource.name}`}
          >
            <Trash2 size={11} />
          </button>
        </span>
      )}
      <ChevronRight
        size={12}
        className="text-muted-foreground group-hover:text-muted-foreground shrink-0 transition-colors"
      />
    </div>
  )
}

// ── ResourceDeleteConfirm ─────────────────────────────────────────────────────

interface ResourceDeleteConfirmProps {
  resourceId: string
  resourceName: string
  isPending: boolean
  onConfirm: () => void
  onCancel: () => void
}

function ResourceDeleteConfirm({
  resourceId,
  resourceName,
  isPending,
  onConfirm,
  onCancel,
}: ResourceDeleteConfirmProps) {
  // Fetched the moment this confirm row appears — surfaces exactly which endpoints,
  // child resources, and nested fields would block the delete up front, instead of
  // only after a blocked attempt's generic "cannot be deleted" sentence (found via
  // UX audit: "doesn't say which").
  const { data: usages, isLoading: usagesLoading } = useResourceUsages(resourceId, true)
  const hasUsages = !!usages && (usages.children.length + usages.endpoints.length + usages.nested_in_fields.length > 0)

  return (
    <div className="px-2 py-1.5 flex flex-col gap-1.5 text-xs rounded-sm bg-destructive/10">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-muted-foreground truncate">
          Delete <span className="text-foreground font-mono">{resourceName}</span>?
        </span>
        <Button
          variant="destructive"
          size="sm"
          className="h-6 px-2 text-[10px]"
          onClick={onConfirm}
          disabled={isPending || hasUsages}
          title={hasUsages ? 'Remove the references below first' : undefined}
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
      {usagesLoading && (
        <p className="text-[10px] text-muted-foreground">Checking what uses this resource…</p>
      )}
      {hasUsages && (
        <div className="flex flex-col gap-0.5 text-[10px] text-muted-foreground">
          <span className="text-foreground font-medium">Can't delete — still in use by:</span>
          {usages.endpoints.map((e) => (
            <span key={e.id} className="truncate">• Endpoint: {e.method} {e.path}{e.name ? ` (${e.name})` : ''}</span>
          ))}
          {usages.children.map((c) => (
            <span key={c.id} className="truncate">• Resource "{c.name}" extends this one</span>
          ))}
          {usages.nested_in_fields.map((f, i) => (
            <span key={i} className="truncate">
              • Field "{f.field_name}" on {f.parent_type === 'dto' ? 'DTO' : f.parent_type === 'endpoint' ? 'Endpoint' : 'Resource'} "{f.parent_name}"
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
