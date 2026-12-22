import { useEffect, useRef, useState } from 'react'
import { Check, Copy, FolderInput, GripVertical, Layers, Link, Lock, MoreHorizontal, PencilLine, SlidersHorizontal, Star, StarOff, Trash2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { playUndo } from '@/lib/sakuga/playUndo'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import { useEndpointPresence } from '@/hooks/useEndpointPresence'
import { presenceChipLabel } from '@/lib/sourcePresence'
import { fuzzyMatch } from '@/lib/fuzzyMatch'
import { useCreateEndpoint, useDeleteEndpoint, useDuplicateEndpoint, useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { useMoveEndpoint } from '@/features/endpoints/queries/useMoveEndpoint'
import { EndpointMoveDialog } from './EndpointMoveDialog'
import { useIsSourceManaged } from '@/features/projects/queries/useProjectIntegrations'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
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
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import type { CreateEndpointPayload, Endpoint } from '@/types/endpoint'
import { copyEndpointLink } from '@/lib/endpointLink'

/** Shift+Up/Down extends the sidebar selection over the next movable row, the same
 *  list Shift+click uses. Returns false for a press this row doesn't handle, so the
 *  tree's own arrow navigation still runs. */
function extendSelectionWithShiftArrow(current: HTMLElement, endpointId: string, key: string): boolean {
  const tree = current.closest('[role="tree"]')
  if (!tree) return false
  const movableItems = Array.from(tree.querySelectorAll<HTMLElement>('[data-tree-movable]'))
  const currentIndex = movableItems.findIndex((el) => el.getAttribute('data-tree-id') === endpointId)
  if (currentIndex === -1) return false

  const selection = useEndpointSelection.getState()
  const storedAnchorId = selection.anchorId
  const anchorId = selection.ids.length > 0 && storedAnchorId !== null
    && movableItems.some((el) => el.getAttribute('data-tree-id') === storedAnchorId)
    ? storedAnchorId
    : endpointId
  const targetIndex = currentIndex + (key === 'ArrowDown' ? 1 : -1)

  // At the edge nothing moves: swallow the key but keep focus where it was. If no
  // selection exists yet, the focused row alone becomes it, ready for a later press.
  if (targetIndex < 0 || targetIndex >= movableItems.length) {
    if (selection.ids.length === 0) selection.selectRange([endpointId], anchorId)
    return true
  }

  const anchorIndex = movableItems.findIndex((el) => el.getAttribute('data-tree-id') === anchorId)
  const [start, end] = anchorIndex < targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex]
  const rangeIds = movableItems
    .slice(start, end + 1)
    .map((el) => el.getAttribute('data-tree-id'))
    .filter((id): id is string => !!id)
  selection.selectRange(rangeIds, anchorId)
  movableItems[targetIndex].focus()
  return true
}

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
  /** The sidebar filter text while one is active. A named row the filter matched only through
   *  its path shows that path beside the name, so the hit doesn't look unrelated to the query. */
  filterQuery?: string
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
  filterQuery,
}: EndpointRowProps) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  // Source-managed (ADR 038 §2): a hand delete wouldn't last (the next push recreates the endpoint
  // without the team's values), so every Delete entry point explains that instead of deleting.
  const managed = useIsSourceManaged(endpoint)
  const deleteEndpoint = useDeleteEndpoint(endpoint.project_id)
  const duplicateEndpoint = useDuplicateEndpoint(endpoint.project_id)
  const createEndpoint = useCreateEndpoint(endpoint.project_id)
  // Held by the row, not the dialog, so the toast's Undo still runs after the dialog unmounts.
  const moveEndpoint = useMoveEndpoint()
  const [isMoveDialogOpen, setIsMoveDialogOpen] = useState(false)
  const rowRef = useRef<HTMLDivElement>(null)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState('')

  // Favoriting is a personal nav aid, not a content edit — available regardless of `canEdit`.
  const isFavorited = useUIStore((s) => s.favoriteEndpoints.some((f) => f.endpointId === endpoint.id))
  const toggleFavoriteEndpoint = useUIStore((s) => s.toggleFavoriteEndpoint)
  const isSelected = useEndpointSelection((s) => s.ids.includes(endpoint.id))
  const toggleSelection = useEndpointSelection((s) => s.toggle)
  const selectRange = useEndpointSelection((s) => s.selectRange)
  const clearSelection = useEndpointSelection((s) => s.clear)

  function handleToggleFavorite() {
    toggleFavoriteEndpoint({
      endpointId: endpoint.id,
      projectId: endpoint.project_id,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
  }

  const matchedOnlyByPath = !!endpoint.name && !!filterQuery && !fuzzyMatch(endpoint.name, filterQuery)

  const isRemovedFromSource = !!endpoint.source?.removed_at
  // Source Sync presence (ADR 031 §7): greyed when the governing environment has a contract that
  // lacks this endpoint, with a chip naming where it does exist. Untagged rows get neither.
  const presence = useEndpointPresence(endpoint)
  const presenceChip = presence.chips.length > 0 ? presenceChipLabel(presence.chips) : null
  const openLabelNotes = [
    isRemovedFromSource && 'removed from source',
    presence.greyed && presence.activeTagged && `not on ${presence.activeTagged.name}`,
    presenceChip,
  ].filter(Boolean)

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: endpoint.id,
  })

  const updateEndpoint = useUpdateEndpoint(endpoint.project_id)
  // The rename input replaces this row while open — send focus back to the Open button on close.
  useFocusOnClose(isEditing, openButtonRef)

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
      response_shape: endpoint.response_shape,
      response_wrapped: endpoint.response_wrapped,
      request_schema_id: endpoint.request_schema_id,
      folder_id: endpoint.folder_id,
      query_params: endpoint.query_params,
      headers: endpoint.headers,
    }
    deleteEndpoint.mutate(endpoint.id, {
      onSuccess: () => {
        // Before the refetch takes the row away, so the effect still has a row to play on.
        void playEffect(rowRef.current, 'delete')
        onDeleted(endpoint.id)
        toast.success(`Deleted "${endpoint.name ?? endpoint.path}"`, {
          action: {
            label: 'Undo',
            onClick: (event) => {
              playUndo(event)
              createEndpoint.mutate(recreatePayload)
            },
          },
        })
      },
      onSettled: () => setShowDeleteDialog(false),
    })
  }

  function handleMove(folderId: string | null, order: number, folderPath: string[], targetName: string) {
    if (folderId === endpoint.folder_id) { setIsMoveDialogOpen(false); return }
    const { id, project_id: projectId, folder_id: previousFolderId, order: previousOrder } = endpoint
    // Same mutation and Undo as dropping the row onto a folder in FolderTreePanel. `mutateAsync`,
    // not `mutate` callbacks: the optimistic move re-homes this row, so it unmounts before the
    // request settles, and a `mutate` callback never runs once its component has unmounted.
    moveEndpoint
      .mutateAsync({ id, projectId, folder_id: folderId, order })
      .then(() => {
        toast.success(`Moved "${label}" to ${targetName}`, {
          action: {
            label: 'Undo',
            onClick: (event) => {
              playUndo(event)
              moveEndpoint.mutate({ id, projectId, folder_id: previousFolderId, order: previousOrder })
            },
          },
        })
        // The menu that opened the dialog went with the old row: focus the moved row where it's
        // visible now, or else the nearest folder on its path that is (collapsed folders render no
        // children), so a keyboard user can move the next one.
        requestAnimationFrame(() => {
          for (const treeId of [id, ...folderPath]) {
            const target = document.querySelector<HTMLElement>(`[data-tree-id="${treeId}"]`)
            if (target) { target.focus(); return }
          }
        })
      })
      // useMoveEndpoint already puts the row back in its old folder.
      .catch(() => toast.error(`Couldn't move "${label}"`))
      .finally(() => setIsMoveDialogOpen(false))
  }

  // Deep link (2026-08-22 UX audit follow-up, deep-linkable-endpoint-URLs opportunity,
  // scoped): write-only — copies a URL that opens this exact endpoint in a fresh tab via
  // WorkspacePage's `?p=&e=` handling. Never restores a session snapshot, so there's
  // nothing here that can go stale the way a full state-restore link could.
  function handleCopyLink() {
    void copyEndpointLink(endpoint.project_id, endpoint.id)
  }

  const label = endpoint.name ?? endpoint.path
  const canRename = canEdit && !managed

  function startRename() {
    setEditName(endpoint.name ?? '')
    setIsEditing(true)
  }

  function commitRename() {
    const name = editName.trim()
    if (!name || name === endpoint.name) { setIsEditing(false); return }
    updateEndpoint.mutate(
      { id: endpoint.id, payload: { name } },
      {
        // The input is still on screen here (onSettled closes it next), so the effect has a box to play on.
        onSuccess: () => void playEffect(renameInputRef.current, 'rename'),
        onSettled: () => setIsEditing(false),
        onError: () => toast.error(`Couldn't rename "${label}"`),
      },
    )
  }

  const deleteItemClass = managed
    ? 'text-muted-foreground'
    : 'text-red-700 dark:text-red-400 focus:text-red-700 dark:focus:text-red-400'
  const deleteItemContent = managed ? (
    <>
      <Lock size={12} className="shrink-0" />
      Delete (managed by sync)
    </>
  ) : (
    <>
      <Trash2 size={12} className="shrink-0" />
      Delete
    </>
  )

  if (isEditing) {
    return (
      <input
        ref={renameInputRef}
        autoFocus
        className="h-7 px-2 w-full text-xs bg-background border border-border rounded-sm placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
        value={editName}
        onChange={(e) => setEditName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commitRename() }
          if (e.key === 'Escape') { e.preventDefault(); setIsEditing(false) }
        }}
        onBlur={commitRename}
        aria-label="Rename endpoint"
        placeholder={endpoint.path}
      />
    )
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
      data-tree-row={endpoint.id}
      // A mouse or pen entering the row (not a touch tap, not mid-drag); the effect's own rate limit
      // keeps the picture calm, while its sound ticks for every row.
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch' && !e.buttons) void playEffect(e.currentTarget, 'tree-hover')
      }}
      className={cn(
        '@container relative min-h-7 px-1 py-0.5 flex items-center gap-1 rounded-sm group',
        'hover:bg-accent hover:text-accent-foreground',
        // Illuminated, not filled — a tinted surface plus a soft inset/outer glow reads
        // as "this object is active" rather than "this row has a background-color"
        // (ADR-023 §4 / 2026-09-13 colorize pass). No colored left border — a card/row
        // side-accent is the single most recognizable AI-slop tell (impeccable craft
        // floor), so the state lives in tint + glow only. Glow is dark-mode only: a light
        // parchment surface has no headroom for it and the tint alone already reads.
        isActive && 'bg-accent text-accent-foreground dark:shadow-[inset_0_0_0_1px_rgba(99,230,255,0.18),0_0_12px_-2px_rgba(99,230,255,0.35)]',
        isSelected && 'bg-primary/10',
        isDragging && 'opacity-50',
      )}
    >
      {canEdit && (
        <span
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 cursor-grab active:cursor-grabbing"
          {...attributes}
          {...listeners}
          aria-label={managed ? `Reorder ${label} (its folder is managed by sync)` : `Drag ${label}`}
        >
          <GripVertical size={11} />
        </span>
      )}
      {/* Sized to its content rather than a fixed w-14 — DELETE/PATCH badges no longer
          reserve 56px for every method, freeing width for the name button below
          (2026-08-20 UX audit P1-4; matches TabBar's existing `w-auto` override). */}
      {/* Greyed by token, not opacity (A11Y-02): the row is still an active control. Both the
          light and `dark:` method colors are overridden. */}
      <MethodBadge
        method={endpoint.method}
        className={cn('w-auto', presence.greyed && 'text-muted-foreground dark:text-muted-foreground')}
      />
      {/* Persistent, not hover-gated — reserves no width for a non-favorited row (only
          renders when true), matching the P1-4 "don't reserve space you don't need"
          principle. The toggle affordance itself lives in the hover cluster below. */}
      {isFavorited && (
        <Star size={10} className="shrink-0 text-yellow-400" fill="currentColor" aria-hidden="true" />
      )}
      {isSelected && (
        <Check size={10} className="shrink-0 text-primary" aria-hidden="true" />
      )}
      {/* An import-created endpoint the last Source Sync push no longer includes (ADR 028 §2).
          Persistent and zero-width otherwise, like the favorite star; the Open button's name
          carries it for assistive tech, and the view strip's badge explains it. */}
      {isRemovedFromSource && (
        <Unlink size={10} className="shrink-0 text-yellow-700 dark:text-yellow-400" aria-hidden="true">
          <title>Removed from source</title>
        </Unlink>
      )}
      {/* The row's only "primary action" control — kept as a real, standalone `<button>`
          rather than nesting it (or the drag handle / edit-duplicate-delete buttons above
          and below) inside a `role="button"` row div, which is an invalid ARIA/HTML content
          model (WCAG 4.1.2 — interactive controls must not nest) and left those controls
          unreliably reachable for assistive tech (2026-08-17 audit). */}
      <button
        ref={openButtonRef}
        type="button"
        {...(treeLevel !== undefined
          ? {
              role: 'treeitem' as const,
              'data-tree-id': endpoint.id,
              'aria-level': treeLevel,
              tabIndex: activeTreeitemId === endpoint.id ? 0 : -1,
              onFocus: () => onFocusTreeitem?.(endpoint.id),
            }
          : {})}
        {...(treeLevel !== undefined && canEdit && !managed
          ? {
              'data-tree-movable': '',
              'aria-selected': isSelected,
            }
          : {})}
        className="flex-1 min-w-14 flex items-center text-left rounded-sm cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={(e) => {
          void playEffect(rowRef.current, 'endpoint-select')
          const movable = treeLevel !== undefined && canEdit && !managed
          if (movable && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            e.stopPropagation()
            toggleSelection(endpoint.id)
            return
          }
          if (movable && e.shiftKey) {
            e.preventDefault()
            e.stopPropagation()
            const tree = (e.currentTarget as HTMLElement).closest('[role="tree"]') as HTMLElement | null
            const movableItems = tree
              ? Array.from(tree.querySelectorAll<HTMLElement>('[data-tree-movable]'))
              : []
            const anchorId = useEndpointSelection.getState().anchorId
            const anchorIndex = anchorId
              ? movableItems.findIndex((el) => el.getAttribute('data-tree-id') === anchorId)
              : -1
            const clickedIndex = movableItems.findIndex((el) => el.getAttribute('data-tree-id') === endpoint.id)
            if (anchorIndex === -1 || clickedIndex === -1) {
              toggleSelection(endpoint.id)
              return
            }
            const [start, end] = anchorIndex < clickedIndex ? [anchorIndex, clickedIndex] : [clickedIndex, anchorIndex]
            const rangeIds = movableItems
              .slice(start, end + 1)
              .map((el) => el.getAttribute('data-tree-id'))
              .filter((id): id is string => !!id)
            selectRange(rangeIds)
            return
          }
          if (useEndpointSelection.getState().ids.length > 0) clearSelection()
          onOpen(endpoint)
        }}
        onKeyDown={(e) => {
          const movable = treeLevel !== undefined && canEdit && !managed
          if (
            movable &&
            e.shiftKey &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey &&
            (e.key === 'ArrowDown' || e.key === 'ArrowUp')
          ) {
            if (extendSelectionWithShiftArrow(e.currentTarget, endpoint.id, e.key)) {
              // The tree's delegated arrow handler would otherwise move focus a second time.
              e.preventDefault()
              e.stopPropagation()
            }
            return
          }
          if (e.key === 'F2' && canRename) { e.preventDefault(); startRename() }
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          useUIStore.getState().pinTab(endpoint.id)
          if (canRename) startRename()
        }}
        aria-label={`Open ${endpoint.method} ${endpoint.path}${openLabelNotes.length > 0 ? ` (${openLabelNotes.join('; ')})` : ''}`}
      >
        {endpoint.name ? (
          <>
            {/* The path stays reachable once a row has a name: the tooltip carries method, path
                and name (UI-07) so a truncated or path-matched row can be recognised. */}
            <span
              className={cn('flex-1 min-w-14 line-clamp-2 break-words text-xs', presence.greyed && 'text-muted-foreground')}
              title={`${endpoint.method} ${endpoint.path} — ${endpoint.name}`}
            >
              {endpoint.name}
            </span>
            {matchedOnlyByPath && (
              <span
                className="shrink min-w-0 max-w-[50%] truncate ml-1 font-mono text-[10px] text-muted-foreground"
                aria-hidden="true"
              >
                {endpoint.path}
              </span>
            )}
          </>
        ) : (
          <span className="flex-1 min-w-14 line-clamp-2 break-all font-mono text-xs text-muted-foreground" title={endpoint.path}>{endpoint.path}</span>
        )}
        {/* A text chip from a 220px row; narrower (the default sidebar width at folder depth),
            an icon with the same tooltip, so the name stays legible. Both are decorative: the
            Open button's accessible name carries the text. */}
        {presenceChip && (
          <>
            <span
              className="hidden @min-[220px]:inline-block shrink-0 max-w-[55%] truncate ml-1 px-1 h-4 leading-4 rounded-sm border border-border text-[10px] text-muted-foreground"
              title={presenceChip}
              aria-hidden="true"
            >
              {presenceChip}
            </span>
            <Layers size={10} className="@min-[220px]:hidden shrink-0 ml-1 text-muted-foreground" aria-hidden="true">
              <title>{presenceChip}</title>
            </Layers>
          </>
        )}
      </button>
      {/* A real flex sibling with an animated width, not an absolute overlay — the `flex-1`
          Open button above shrinks to yield space the instant this cluster's width grows,
          so the two can never occupy the same pixels. The prior absolute+opacity-0 overlay
          only masked the click-stealing at rest; the moment it became visible on hover it
          sat back on top of the Open button and silently intercepted ~80% of its click
          target (2026-08-24 role-based audit P0). `w-0` + `overflow-hidden` keep it costing
          zero row width while hidden, same as the overlay did, without occluding anything
          once revealed. Hidden below a 290px container width — a narrower row can't fit
          this cluster's 106–132px beside a DELETE badge and the favorite star without squeezing the name past legibility (2026-08-31 UX
          report); the compact `MoreHorizontal` trigger below takes over at that width. */}
      <span
        className={cn(
          'hidden @min-[290px]:flex shrink-0 overflow-hidden items-center gap-0.5 pl-1 rounded-sm bg-accent w-0 transition-[width] duration-150',
          canEdit
            ? managed ? 'group-hover:w-[106px] group-focus-within:w-[106px]' : 'group-hover:w-[132px] group-focus-within:w-[132px]'
            : 'group-hover:w-7 group-focus-within:w-7',
        )}
      >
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
              title="Details…"
            >
              <SlidersHorizontal size={11} />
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
            {!managed && (
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
                onClick={() => setIsMoveDialogOpen(true)}
                aria-label={`Move ${label}`}
                title="Move to…"
              >
                <FolderInput size={11} />
              </button>
            )}
            {managed ? (
              // Not `disabled`: it stays focusable and opens the explanation (A11Y: a disabled
              // control keeps its reason).
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
                onClick={() => setShowDeleteDialog(true)}
                aria-disabled="true"
                aria-label={`Delete ${label} (managed by sync)`}
                title="Managed by sync: delete the operation in the code"
              >
                <Lock size={11} />
              </button>
            ) : (
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm"
                onClick={() => setShowDeleteDialog(true)}
                aria-label={`Delete ${label}`}
                title="Delete"
              >
                <Trash2 size={11} />
              </button>
            )}
          </>
        )}
      </span>
      {/* The "…" trigger: a single fixed-width trigger instead of up to four adjacent icon
          buttons, so a cramped sidebar can't turn "tap the name" into "tap Delete by
          accident." Reserves a constant 24px rather than animating width, since it's
          always either the cluster or this, never both. Other rows: hidden below 150px
          and at 290px or wider (the hover cluster owns the wide row), shown on hover or
          focus between. The open row shows it at rest from 150px up, so on a wide open
          row a hover shows both the cluster and "…" (accepted). The right-click menu
          reaches every action. */}
      {/* Rename icon on the open row (F2 does the same from the focused row). */}
      {isActive && canRename && (
        <button
          type="button"
          className="hidden @min-[220px]:flex shrink-0 w-6 h-6 items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
          onClick={startRename}
          aria-label={`Rename ${label}`}
          title="Rename (F2)"
        >
          <PencilLine size={11} />
        </button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            'shrink-0 w-6 h-6 items-center justify-center text-muted-foreground data-popup-open:opacity-100 hover:text-foreground rounded-sm',
            isActive
              ? 'hidden @min-[100px]:flex opacity-100'
              : cn(
                  'hidden @min-[100px]:@max-[289px]:flex opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
                  !presenceChip && 'absolute right-1 top-1/2 -translate-y-1/2 bg-accent',
                ),
          )}
          aria-label={`More actions for ${endpoint.name ?? endpoint.path}`}
          title="More actions"
        >
          <MoreHorizontal size={13} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={handleToggleFavorite}>
            {isFavorited ? <StarOff size={12} className="shrink-0" /> : <Star size={12} className="shrink-0" />}
            {isFavorited ? 'Remove from favorites' : 'Add to favorites'}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleCopyLink}>
            <Link size={12} className="shrink-0" />
            Copy link
          </DropdownMenuItem>
          {canEdit && (
            <>
              {canRename && (
                <DropdownMenuItem onClick={startRename}>
                  <PencilLine size={12} className="shrink-0" />
                  Rename
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => onEdit(endpoint)}>
                <SlidersHorizontal size={12} className="shrink-0" />
                Details…
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => duplicateEndpoint.mutate(endpoint.id)}>
                <Copy size={12} className="shrink-0" />
                Duplicate
              </DropdownMenuItem>
              {/* A synced endpoint's folder comes from the code (ADR 038 §2); Details… explains that. */}
              {!managed && (
                <DropdownMenuItem onClick={() => setIsMoveDialogOpen(true)}>
                  <FolderInput size={12} className="shrink-0" />
                  Move to…
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem className={deleteItemClass} onClick={() => setShowDeleteDialog(true)}>
                {deleteItemContent}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    </ContextMenuTrigger>
    <ContextMenuContent>
      <ContextMenuItem onClick={handleToggleFavorite}>
        {isFavorited ? <StarOff size={12} className="shrink-0" /> : <Star size={12} className="shrink-0" />}
        {isFavorited ? 'Remove from favorites' : 'Add to favorites'}
      </ContextMenuItem>
      <ContextMenuItem onClick={handleCopyLink}>
        <Link size={12} className="shrink-0" />
        Copy link
      </ContextMenuItem>
      {canEdit && (
        <>
          <ContextMenuSeparator />
          {canRename && (
            <ContextMenuItem onClick={startRename}>
              <PencilLine size={12} className="shrink-0" />
              Rename
            </ContextMenuItem>
          )}
          <ContextMenuItem onClick={() => onEdit(endpoint)}>
            <SlidersHorizontal size={12} className="shrink-0" />
            Details…
          </ContextMenuItem>
          <ContextMenuItem onClick={() => duplicateEndpoint.mutate(endpoint.id)}>
            <Copy size={12} className="shrink-0" />
            Duplicate
          </ContextMenuItem>
          {!managed && (
            <ContextMenuItem onClick={() => setIsMoveDialogOpen(true)}>
              <FolderInput size={12} className="shrink-0" />
              Move to…
            </ContextMenuItem>
          )}
          <ContextMenuSeparator />
          <ContextMenuItem className={deleteItemClass} onClick={() => setShowDeleteDialog(true)}>
            {deleteItemContent}
          </ContextMenuItem>
        </>
      )}
    </ContextMenuContent>
    </ContextMenu>

    {canEdit && !managed && (
      <EndpointMoveDialog
        endpoint={endpoint}
        open={isMoveDialogOpen}
        onOpenChange={setIsMoveDialogOpen}
        onMove={handleMove}
      />
    )}

    <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
      {managed ? (
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Managed by sync</AlertDialogTitle>
          <AlertDialogDescription>
            &ldquo;{label}&rdquo; comes from the code&apos;s OpenAPI contract. Deleting it here
            wouldn&apos;t last: the next push would create it again, without your team&apos;s values,
            headers and examples. Remove the operation from the code instead; once no contract has it,
            the next push deletes it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setShowDeleteDialog(false)}>
            Close
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
      ) : (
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
      )}
    </AlertDialog>
    </>
  )
}
