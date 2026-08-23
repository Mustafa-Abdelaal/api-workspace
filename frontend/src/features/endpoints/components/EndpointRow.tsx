import { useEffect, useRef, useState } from 'react'
import { Copy, GripVertical, Link, Pencil, Star, StarOff, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { useUIStore } from '@/lib/store'
import { useCreateEndpoint, useDeleteEndpoint, useDuplicateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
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
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from '@/components/ui/context-menu'
import type { CreateEndpointPayload, Endpoint } from '@/types/endpoint'

interface EndpointRowProps {
  endpoint: Endpoint
  isActive: boolean
  canEdit: boolean
  onOpen: (endpoint: Endpoint) => void
  onEdit: (endpoint: Endpoint) => void
  onDeleted: (id: string) => void
  /** Set only when rendered inside `FolderTreePanel`'s `role="tree"` — makes the "Open"
   *  button double as this leaf's `role="treeitem"` (aria-level + roved tabIndex, see
   *  `FolderRow`'s matching comment). Left `undefined` for the standalone, non-tree
   *  `EndpointPanel` usage, which keeps this row a plain button with no behavior change. */
  treeLevel?: number
  activeTreeitemId?: string | null
  onFocusTreeitem?: (id: string) => void
}

export function EndpointRow({
  endpoint,
  isActive,
  canEdit,
  onOpen,
  onEdit,
  onDeleted,
  treeLevel,
  activeTreeitemId,
  onFocusTreeitem,
}: EndpointRowProps) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const deleteEndpoint = useDeleteEndpoint(endpoint.project_id)
  const duplicateEndpoint = useDuplicateEndpoint(endpoint.project_id)
  const createEndpoint = useCreateEndpoint(endpoint.project_id)
  const rowRef = useRef<HTMLDivElement>(null)

  // Favoriting is a personal nav aid, not a content edit — available regardless of `canEdit`.
  const isFavorited = useUIStore((s) => s.favoriteEndpoints.some((f) => f.endpointId === endpoint.id))
  const toggleFavoriteEndpoint = useUIStore((s) => s.toggleFavoriteEndpoint)

  function handleToggleFavorite() {
    toggleFavoriteEndpoint({
      endpointId: endpoint.id,
      projectId: endpoint.project_id,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
  }

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: endpoint.id,
  })

  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [isActive])

  function handleDeleteConfirm() {
    // Captured before delete so Undo can re-create the same endpoint — a delete here is
    // reversible by a single re-create, so it gets an Undo toast like FolderRow's
    // move-undo and ExtractResourceDialog's create-undo (2026-08-20 UX audit P1-5 remainder).
    const recreatePayload: CreateEndpointPayload = {
      method: endpoint.method,
      path: endpoint.path,
      name: endpoint.name,
      description: endpoint.description,
      auth_type: endpoint.auth_type,
      auth_config: endpoint.auth_config,
      resource_id: endpoint.resource_id,
      request_schema_id: endpoint.request_schema_id,
      folder_id: endpoint.folder_id,
      query_params: endpoint.query_params,
      headers: endpoint.headers,
    }
    deleteEndpoint.mutate(endpoint.id, {
      onSuccess: () => {
        onDeleted(endpoint.id)
        toast.success(`Deleted "${endpoint.name ?? endpoint.path}"`, {
          action: {
            label: 'Undo',
            onClick: () => createEndpoint.mutate(recreatePayload),
          },
        })
      },
      onSettled: () => setShowDeleteDialog(false),
    })
  }

  // Deep link (2026-08-22 UX audit follow-up, deep-linkable-endpoint-URLs opportunity,
  // scoped): write-only — copies a URL that opens this exact endpoint in a fresh tab via
  // WorkspacePage's `?p=&e=` handling. Never restores a session snapshot, so there's
  // nothing here that can go stale the way a full state-restore link could.
  function handleCopyLink() {
    const url = `${window.location.origin}/workspace?p=${endpoint.project_id}&e=${endpoint.id}`
    void navigator.clipboard.writeText(url)
    toast.success('Link copied')
  }

  return (
    <>
    <ContextMenu>
    <ContextMenuTrigger>
    <div
      ref={(node) => {
        setNodeRef(node)
        rowRef.current = node
      }}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="endpoint-row"
      className={cn(
        'relative h-7 px-1 flex items-center gap-1 rounded-sm group',
        'hover:bg-accent hover:text-accent-foreground',
        isActive && 'bg-accent text-accent-foreground',
        isDragging && 'opacity-50',
      )}
    >
      {canEdit && (
        <span
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 cursor-grab active:cursor-grabbing"
          {...attributes}
          {...listeners}
          aria-label={`Drag ${endpoint.name ?? endpoint.path}`}
        >
          <GripVertical size={11} />
        </span>
      )}
      {/* Sized to its content rather than a fixed w-14 — DELETE/PATCH badges no longer
          reserve 56px for every method, freeing width for the name button below
          (2026-08-20 UX audit P1-4; matches TabBar's existing `w-auto` override). */}
      <MethodBadge method={endpoint.method} className="w-auto" />
      {/* Persistent, not hover-gated — reserves no width for a non-favorited row (only
          renders when true), matching the P1-4 "don't reserve space you don't need"
          principle. The toggle affordance itself lives in the hover cluster below. */}
      {isFavorited && (
        <Star size={10} className="shrink-0 text-yellow-400" fill="currentColor" aria-hidden="true" />
      )}
      {/* The row's only "primary action" control — kept as a real, standalone `<button>`
          rather than nesting it (or the drag handle / edit-duplicate-delete buttons above
          and below) inside a `role="button"` row div, which is an invalid ARIA/HTML content
          model (WCAG 4.1.2 — interactive controls must not nest) and left those controls
          unreliably reachable for assistive tech (2026-08-17 audit). */}
      <button
        type="button"
        {...(treeLevel !== undefined
          ? {
              role: 'treeitem' as const,
              'aria-level': treeLevel,
              tabIndex: activeTreeitemId === endpoint.id ? 0 : -1,
              onFocus: () => onFocusTreeitem?.(endpoint.id),
            }
          : {})}
        className="flex-1 min-w-10 flex items-center text-left rounded-sm cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onOpen(endpoint)}
        aria-label={`Open ${endpoint.method} ${endpoint.path}`}
      >
        {endpoint.name ? (
          <span className="flex-1 min-w-10 truncate text-xs" title={endpoint.name}>{endpoint.name}</span>
        ) : (
          <span className="flex-1 min-w-10 truncate font-mono text-xs text-muted-foreground" title={endpoint.path}>{endpoint.path}</span>
        )}
      </button>
      {/* Absolutely positioned instead of a flex sibling — the previous layout reserved
          76px of every row for these three buttons even while invisible at rest, which
          is what crushed the name button down to ~40px (2026-08-20 UX audit P1-4). An
          opaque background matches the row's own hover/active fill so the buttons don't
          float over the truncated name text without a backdrop. */}
      {/* pointer-events-none at rest keeps this cluster's hit-region inert while it's
          invisible — without it, these buttons stay clickable under the name button's own
          click target even at opacity-0, so a click on what looks like empty row space can
          silently fire "Duplicate" (2026-08-22 UX audit follow-up, regression from the
          original P1-4 fix above). */}
      <span className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-0.5 pl-1 rounded-sm bg-accent opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
        <button
          className={cn(
            'w-6 h-6 flex items-center justify-center rounded-sm',
            isFavorited ? 'text-yellow-400' : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={handleToggleFavorite}
          aria-pressed={isFavorited}
          aria-label={isFavorited ? `Remove ${endpoint.name ?? endpoint.path} from favorites` : `Add ${endpoint.name ?? endpoint.path} to favorites`}
          title={isFavorited ? 'Remove from favorites' : 'Add to favorites'}
        >
          <Star size={11} fill={isFavorited ? 'currentColor' : 'none'} />
        </button>
        {canEdit && (
          <>
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
              onClick={() => onEdit(endpoint)}
              aria-label={`Edit ${endpoint.name ?? endpoint.path}`}
              title="Edit"
            >
              <Pencil size={11} />
            </button>
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
              onClick={() => duplicateEndpoint.mutate(endpoint.id)}
              aria-label={`Duplicate ${endpoint.name ?? endpoint.path}`}
              title="Duplicate"
              disabled={duplicateEndpoint.isPending}
            >
              <Copy size={11} />
            </button>
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm"
              onClick={() => setShowDeleteDialog(true)}
              aria-label={`Delete ${endpoint.name ?? endpoint.path}`}
              title="Delete"
            >
              <Trash2 size={11} />
            </button>
          </>
        )}
      </span>
    </div>
    </ContextMenuTrigger>
    <ContextMenuContent>
      <ContextMenuItem onClick={handleToggleFavorite}>
        {isFavorited ? <StarOff size={12} className="shrink-0" /> : <Star size={12} className="shrink-0" />}
        {isFavorited ? 'Remove from favorites' : 'Add to favorites'}
      </ContextMenuItem>
      <ContextMenuItem onClick={handleCopyLink}>
        <Link size={12} className="shrink-0" />
        Copy Link
      </ContextMenuItem>
      {canEdit && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => onEdit(endpoint)}>
            <Pencil size={12} className="shrink-0" />
            Edit
          </ContextMenuItem>
          <ContextMenuItem onClick={() => duplicateEndpoint.mutate(endpoint.id)}>
            <Copy size={12} className="shrink-0" />
            Duplicate
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            className="text-red-700 dark:text-red-400 focus:text-red-700 dark:focus:text-red-400"
            onClick={() => setShowDeleteDialog(true)}
          >
            <Trash2 size={12} className="shrink-0" />
            Delete
          </ContextMenuItem>
        </>
      )}
    </ContextMenuContent>
    </ContextMenu>

    <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete endpoint</AlertDialogTitle>
          <AlertDialogDescription>
            Delete &ldquo;{endpoint.name ?? endpoint.path}&rdquo;? You can undo this from the toast
            right after deleting.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setShowDeleteDialog(false)}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={handleDeleteConfirm}
            disabled={deleteEndpoint.isPending}
          >
            {deleteEndpoint.isPending ? 'Deleting…' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  )
}
