import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ChevronRight, Copy, Folder as FolderIcon, FolderInput, FolderOpen, FolderPlus, GripVertical, ListChecks, MoreHorizontal, Pencil, Trash2, Workflow } from 'lucide-react'
import { useFolderOpen } from '@/lib/sidebarFolders'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { endpointsInSidebarOrder, folderCheckTabId } from '@/lib/folderCheck'
import { useFolderCheckStore } from '@/stores/folderCheckStore'
import { playEffect } from '@/lib/sakuga'
import { playUndo } from '@/lib/sakuga/playUndo'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { subtreeHasEndpoint, collectDescendantFolders, type FolderDropPosition } from '@/lib/folderTree'
import { EndpointRow } from '@/features/endpoints/components/EndpointRow'
import { useUpdateFolder, useDeleteFolder, useCreateFolder, useDuplicateFolder } from '@/features/folders/queries/useFolderMutations'
import { FolderTreePicker } from '@/features/folders/components/FolderTreePicker'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'

const MAX_NAMED_DESCENDANTS = 5

function formatDescendantNames(folders: Folder[]): string {
  const names = folders.map((f) => f.name)
  if (names.length <= MAX_NAMED_DESCENDANTS) return names.join(', ')
  const shown = names.slice(0, MAX_NAMED_DESCENDANTS)
  const remaining = names.length - MAX_NAMED_DESCENDANTS
  return `${shown.join(', ')}, and ${remaining} more`
}

interface FolderRowProps {
  folder: Folder
  depth: number
  childrenOf: (parentId: string) => Folder[]
  endpointsInFolder: (folderId: string) => Endpoint[]
  /** The project's full, flat folder list — threaded down from `FolderTreePanel`'s own
   *  `useFolderList` read instead of each row subscribing to the query itself (audit
   *  2026-08-17 §5 P2 — one query subscription per row). Used only by the "Move to…"
   *  picker (needs every folder as a candidate target) and its sibling-order calc. */
  allFolders: Folder[]
  invalidDropIds: Set<string>
  /** Id of the folder row currently under the drag pointer, or `null` — threaded down
   *  the same way as `invalidDropIds` so any row can tell whether it's the current
   *  target without each row needing its own `over`-tracking state. */
  dragOverFolderId: string | null
  dragOverPosition: FolderDropPosition | null
  activeTabId: string | null
  projectId: string
  canEdit: boolean
  onOpenEndpoint: (endpoint: Endpoint) => void
  onEditEndpoint: (endpoint: Endpoint) => void
  onEndpointDeleted: (id: string) => void
  onAddEndpoint: (folderId: string) => void
  forceExpand?: boolean
  /** The sidebar filter text, passed on to each `EndpointRow` so a row that matched only on its
   *  path can show it. Undefined when no filter is active. */
  filterQuery?: string
  /** Roving-tabindex state for the `role="tree"` this row belongs to (see
   *  `FolderTreePanel`'s tree-semantics implementation notes) — the row's own
   *  `role="treeitem"` toggle button is the tree's only tab stop when its id matches;
   *  every other row's equivalent control is `tabIndex={-1}` and reached via the
   *  tree-root's delegated arrow-key handler instead of sequential Tab. */
  activeTreeitemId: string | null
  onFocusTreeitem: (id: string) => void
}

export function FolderRow({
  folder,
  depth,
  childrenOf,
  endpointsInFolder,
  allFolders,
  invalidDropIds,
  dragOverFolderId,
  dragOverPosition,
  activeTabId,
  projectId,
  canEdit,
  onOpenEndpoint,
  onEditEndpoint,
  onEndpointDeleted,
  onAddEndpoint,
  forceExpand,
  filterQuery,
  activeTreeitemId,
  onFocusTreeitem,
}: FolderRowProps) {
  const [isExpanded, setIsExpanded] = useFolderOpen(projectId, folder.id)
  // A search opens every matching folder, but the user can still collapse one to skim a
  // long result list — tracked apart from `isExpanded` so a row that stays mounted gets its
  // pre-search open/closed state back once the search clears, and reset so each new search
  // or new query starts open.
  const [isCollapsedInSearch, setIsCollapsedInSearch] = useState(false)
  const [prevForceExpand, setPrevForceExpand] = useState(forceExpand)
  if (forceExpand !== prevForceExpand) {
    setPrevForceExpand(forceExpand)
    setIsCollapsedInSearch(false)
  }
  const [prevFilterQuery, setPrevFilterQuery] = useState(filterQuery)
  if (filterQuery !== prevFilterQuery) {
    setPrevFilterQuery(filterQuery)
    setIsCollapsedInSearch(false)
  }
  const expanded = forceExpand ? !isCollapsedInSearch : isExpanded

  function toggleExpanded() {
    void playEffect(rowRef.current, 'folder-toggle', { open: !expanded })
    if (forceExpand) setIsCollapsedInSearch((v) => !v)
    else setIsExpanded(!isExpanded)
  }
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(folder.name)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [isCreatingSubFolder, setIsCreatingSubFolder] = useState(false)
  const [newSubFolderName, setNewSubFolderName] = useState('')
  const treeitemRef = useRef<HTMLButtonElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
  // The rename input replaces this row, and the new-subfolder input is opened from a menu
  // that has closed by then — send focus back to the row when either one closes.
  useFocusOnClose(isEditing, treeitemRef)
  useFocusOnClose(isCreatingSubFolder, treeitemRef)
  const [isMoveDialogOpen, setIsMoveDialogOpen] = useState(false)

  const updateFolder = useUpdateFolder(projectId)
  const deleteFolder = useDeleteFolder(projectId)
  const createFolder = useCreateFolder(projectId)
  const duplicateFolder = useDuplicateFolder(projectId)
  const openTab = useUIStore((s) => s.openTab)
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  const setPendingScenarioSeed = useUIStore((s) => s.setPendingScenarioSeed)

  const children = childrenOf(folder.id)
  const endpoints = endpointsInFolder(folder.id)
  const hasWorkflowEndpoints = subtreeHasEndpoint(folder.id, () => true, childrenOf, endpointsInFolder)
  const hasGetEndpoints = subtreeHasEndpoint(folder.id, (ep) => ep.method === 'GET', childrenOf, endpointsInFolder)
  // A new Workflow with one step per endpoint here and in every subfolder, in the order the sidebar
  // draws them, named after the folder; opened like ScenarioSuitePanel's New Workflow (a temp tab
  // id, a one-shot seed).
  function startWorkflowFromFolder() {
    const seeded = endpointsInSidebarOrder(folder.id, childrenOf, endpointsInFolder)
    const tabId = crypto.randomUUID()
    setPendingScenarioSeed(tabId, { initialEndpoints: seeded, initialName: folder.name })
    openTab({ type: 'scenario', id: tabId, endpointId: '', projectId })
    setScenarioTabViewMode(tabId, 'edit')
  }
  // One results tab per folder: asking again focuses it and reruns. No edit permission needed.
  function checkFolder() {
    const id = folderCheckTabId(folder.id)
    useFolderCheckStore.getState().request(id)
    openTab({ type: 'folder-check', id, endpointId: '', folderId: folder.id, label: folder.name, projectId })
  }
  const descendantFolders = showDeleteDialog ? collectDescendantFolders(folder.id, childrenOf) : []
  // Every endpoint that will be re-homed to root on delete — this folder's own, plus every
  // descendant folder's (a 2-level-cap-era count would have missed endpoints held several
  // levels down, flattened by the `nullOnDelete` FK).
  const descendantEndpointCount = showDeleteDialog
    ? endpoints.length + descendantFolders.reduce((sum, f) => sum + endpointsInFolder(f.id).length, 0)
    : 0
  // Excludes this folder and its own subtree from the "Move to…" picker — the same
  // self/descendant rule the drag-and-drop path enforces, just via a keyboard-reachable UI.
  const moveTargetFolders = isMoveDialogOpen
    ? allFolders.filter(
        (f) => f.id !== folder.id && !collectDescendantFolders(folder.id, childrenOf).some((d) => d.id === f.id),
      )
    : []
  // No other folder exists to move into, and this folder is already at root — the
  // picker's only row ("None (root)") is already the current selection, a dead end
  // with nothing to pick (2026-08-17 audit, §5 "Move dialog can be a dead end").
  const isMoveDeadEnd = isMoveDialogOpen && moveTargetFolders.length === 0 && folder.parent_id === null
  const sortedEndpoints = [...endpoints].sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at))
  const endpointIds = sortedEndpoints.map((e) => e.id)
  const sortedChildren = [...children].sort((a, b) => a.order - b.order)

  const { attributes, listeners, setNodeRef: setDragRef, transform, isDragging } = useDraggable({
    id: folder.id,
    data: { type: 'folder' },
  })
  // Deliberately not `disabled` — a disabled droppable never reports `isOver`, which would
  // make an invalid drop target look identical to "no target found yet" (no feedback at
  // all). Kept droppable so `isOver` still fires here; `isInvalidTarget` renders it as a
  // blocked state instead. `handleDragEnd`'s own invalidDropIds check is what actually
  // prevents the reparent — this only controls visual feedback.
  const isInvalidTarget = invalidDropIds.has(folder.id)
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: folder.id })
  // `isOver` (above) and `dragOverFolderId === folder.id` (below) are two independent
  // readings of "is this row the current drop target" — dnd-kit's own per-row hook, and
  // the position FolderTreePanel resolved from the same underlying collision. They should
  // always agree; `isOver` still gates rendering so a stale `dragOverPosition` from the
  // previous target can never flash on the wrong row for one frame.
  const dropPosition = isOver && dragOverFolderId === folder.id ? dragOverPosition : null

  function commitRename() {
    const name = editName.trim()
    if (!name || name === folder.name) { setIsEditing(false); return }
    updateFolder.mutate(
      { id: folder.id, payload: { name } },
      {
        // The input is still on screen here (onSettled closes it next), so the effect has a box to play on.
        onSuccess: () => void playEffect(renameInputRef.current, 'rename'),
        onSettled: () => setIsEditing(false),
      },
    )
  }

  function confirmDelete() {
    deleteFolder.mutate(folder.id, {
      // Before the refetch takes the row away, so the effect still has a row to play on.
      onSuccess: () => void playEffect(rowRef.current, 'delete'),
      onSettled: () => setShowDeleteDialog(false),
    })
  }

  function startRename() {
    setEditName(folder.name)
    setIsEditing(true)
  }

  function startNewSubFolder() {
    setIsExpanded(true)
    setIsCollapsedInSearch(false)
    setIsCreatingSubFolder(true)
  }

  function commitNewSubFolder() {
    const name = newSubFolderName.trim()
    if (!name) { setIsCreatingSubFolder(false); return }
    // Matches the order scheme every other folder-placing write path uses (drag-reparent's
    // `handleDragEnd`, this row's own `handleMoveTo` below) — `children.length` disagreed
    // with `max(order) + 1` once a re-parent left a gap, letting new subfolders land mid-list.
    const newOrder = children.length > 0 ? Math.max(...children.map((f) => f.order)) + 1 : 0
    createFolder.mutate(
      { name, parent_id: folder.id, order: newOrder },
      {
        onSuccess: () => {
          setNewSubFolderName('')
          setIsCreatingSubFolder(false)
        },
        onError: () => setIsCreatingSubFolder(false),
      },
    )
  }

  function handleMoveTo(newParentId: string | null) {
    if (newParentId === folder.parent_id) { setIsMoveDialogOpen(false); return }
    const siblings = allFolders.filter((f) => f.parent_id === newParentId && f.id !== folder.id)
    const newOrder = siblings.length > 0 ? Math.max(...siblings.map((f) => f.order)) + 1 : 0
    const targetName = allFolders.find((f) => f.id === newParentId)?.name ?? 'root'
    // Same fire-and-forget gap as the drag-reparent path in FolderTreePanel — this is the
    // keyboard-reachable equivalent of that same mutation, so it gets the same Undo.
    const previousParentId = folder.parent_id
    const previousOrder = folder.order
    updateFolder.mutate(
      { id: folder.id, payload: { parent_id: newParentId, order: newOrder } },
      {
        onSuccess: () => {
          toast.success(`Moved "${folder.name}" to ${targetName}`, {
            action: {
              label: 'Undo',
              onClick: (event) => {
                playUndo(event)
                updateFolder.mutate({
                  id: folder.id,
                  payload: { parent_id: previousParentId, order: previousOrder },
                })
              },
            },
          })
        },
        onSettled: () => setIsMoveDialogOpen(false),
      },
    )
  }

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
        aria-label="Rename folder"
      />
    )
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger>
          <div
            ref={(node) => {
              setDragRef(node)
              setDropRef(node)
              rowRef.current = node
            }}
            style={{ transform: CSS.Translate.toString(transform) }}
            data-testid="folder-row"
            data-tree-row={folder.id}
            // A mouse or pen entering the row (not a touch tap, not mid-drag); the effect's own rate
            // limit keeps the picture calm, while its sound ticks for every row.
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch' && !e.buttons) void playEffect(e.currentTarget, 'tree-hover')
            }}
            className={cn(
              '@container relative min-h-7 px-2 py-0.5 flex items-center gap-1.5 rounded-sm group',
              'hover:bg-accent hover:text-accent-foreground',
              isOver && !isInvalidTarget && dropPosition === 'inside' && 'ring-2 ring-inset ring-blue-500 dark:ring-blue-400',
              isOver && isInvalidTarget && 'ring-2 ring-inset ring-destructive cursor-not-allowed',
              isDragging && 'opacity-50',
            )}
          >
            {/* Sibling-insertion indicator (audit §5 P1 — a folder drag used to only ever
                re-parent). An absolutely-positioned line rather than a real border so it
                never nudges the row's own layout while a drag is hovering it. Distinct
                from the `ring-2` above, which still means "drop inside as a child." */}
            {isOver && !isInvalidTarget && dropPosition === 'before' && (
              <span className="absolute -top-px inset-x-0 h-0.5 rounded-full bg-blue-500 dark:bg-blue-400 pointer-events-none" />
            )}
            {isOver && !isInvalidTarget && dropPosition === 'after' && (
              <span className="absolute -bottom-px inset-x-0 h-0.5 rounded-full bg-blue-500 dark:bg-blue-400 pointer-events-none" />
            )}
            {canEdit && (
              <span
                className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 cursor-grab active:cursor-grabbing"
                {...attributes}
                {...listeners}
                aria-label={`Drag folder ${folder.name}`}
              >
                <GripVertical size={11} />
              </span>
            )}
            {/* The row's own toggle affordance is kept as a real, standalone `<button>`
                rather than putting `role="button"` on the row div, which would nest this
                control's own interactive descendants (the drag handle above) inside another
                interactive element — an invalid ARIA/HTML content model (WCAG 4.1.2) that
                left the drag handle unreliably reachable for assistive tech (2026-08-17
                audit). It doubles as this row's `role="treeitem"` — `aria-level`/
                `aria-expanded` convey depth/state directly instead of baking them into the
                name, and `tabIndex` is roved by `FolderTreePanel` so only one treeitem in
                the whole sidebar is a Tab stop; ArrowUp/Down/Left/Right/Home/End are handled
                by that same ancestor's delegated `role="tree"` keydown handler, not here.
                The drag handle and row action buttons are deliberately left out of the
                roving set (unchanged, always tabbable) to avoid touching the already-verified
                DnD keyboard model in the same pass. */}
            <button
              ref={treeitemRef}
              type="button"
              role="treeitem"
              data-tree-id={folder.id}
              aria-level={depth + 1}
              className="flex-1 min-w-14 flex items-center gap-1.5 text-left rounded-sm cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={folder.name}
              aria-expanded={expanded}
              tabIndex={activeTreeitemId === folder.id ? 0 : -1}
              onFocus={() => onFocusTreeitem(folder.id)}
              onClick={toggleExpanded}
              onDoubleClick={(e) => { e.stopPropagation(); if (canEdit) startRename() }}
            >
              <ChevronRight
                size={11}
                className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')}
              />
              {expanded
                ? <FolderOpen size={12} className="shrink-0 text-muted-foreground" />
                : <FolderIcon size={12} className="shrink-0 text-muted-foreground" />}
              <span
                className={cn('flex-1 min-w-10 line-clamp-2 break-words text-xs', depth === 0 ? 'font-medium' : 'text-muted-foreground')}
                title={folder.name}
              >
                {folder.name}
              </span>
            </button>
            {/* Rename/delete/move/new-subfolder were previously reachable only via
                right-click, with zero on-row cue that a context menu exists — a
                discoverability inconsistency with EndpointRow's identical hover-reveal
                cluster just below it in the same tree (2026-08-24 launch-readiness
                audit). A real flex sibling with an animated width, not an absolute
                overlay — matches EndpointRow's own fix for the same click-stealing bug.
                Hidden below a 257px container width (EndpointRow's wider cluster switches
                at 290px) — a narrow row can't fit this cluster's 106px without squeezing
                the name past legibility (2026-08-31 UX report); the compact
                `MoreHorizontal` trigger below takes over at that width. */}
            {canEdit && (
              <span
                className="hidden @min-[257px]:flex shrink-0 overflow-hidden items-center gap-0.5 pl-1 rounded-sm bg-accent w-0 transition-[width] duration-150 group-hover:w-[106px] group-focus-within:w-[106px]"
              >
                <button
                  className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
                  onClick={startRename}
                  aria-label={`Rename ${folder.name}`}
                  title="Rename"
                >
                  <Pencil size={11} />
                </button>
                <button
                  className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
                  onClick={startNewSubFolder}
                  aria-label={`New subfolder in ${folder.name}`}
                  title="New Subfolder"
                >
                  <FolderPlus size={11} />
                </button>
                <button
                  className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
                  onClick={() => setIsMoveDialogOpen(true)}
                  aria-label={`Move ${folder.name}`}
                  title="Move to…"
                >
                  <FolderInput size={11} />
                </button>
                <button
                  className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm"
                  onClick={() => setShowDeleteDialog(true)}
                  aria-label={`Delete ${folder.name}`}
                  title="Delete"
                >
                  <Trash2 size={11} />
                </button>
              </span>
            )}
            {(canEdit || hasWorkflowEndpoints) && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="hidden @min-[100px]:@max-[256px]:flex shrink-0 w-6 h-6 items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-popup-open:opacity-100 hover:text-foreground rounded-sm absolute right-1 top-1/2 -translate-y-1/2 bg-accent"
                  aria-label={`More actions for ${folder.name}`}
                  title="More actions"
                >
                  <MoreHorizontal size={13} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canEdit && (
                    <>
                      <DropdownMenuItem onClick={startRename}>
                        <Pencil size={12} className="shrink-0" />
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={startNewSubFolder}>
                        <FolderPlus size={12} className="shrink-0" />
                        New Subfolder
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => duplicateFolder.mutate(folder.id)}>
                        <Copy size={12} className="shrink-0" />
                        Duplicate
                      </DropdownMenuItem>
                    </>
                  )}
                  {hasGetEndpoints && (
                    <DropdownMenuItem onClick={checkFolder}>
                      <ListChecks size={12} className="shrink-0" />
                      Check folder
                    </DropdownMenuItem>
                  )}
                  {hasWorkflowEndpoints && (
                    <DropdownMenuItem onClick={startWorkflowFromFolder}>
                      <Workflow size={12} className="shrink-0" />
                      New workflow from folder
                    </DropdownMenuItem>
                  )}
                  {canEdit && (
                    <>
                      <DropdownMenuItem onClick={() => setIsMoveDialogOpen(true)}>
                        <FolderInput size={12} className="shrink-0" />
                        Move to…
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-red-700 dark:text-red-400 focus:text-red-700 dark:focus:text-red-400"
                        onClick={() => setShowDeleteDialog(true)}
                      >
                        <Trash2 size={12} className="shrink-0" />
                        Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </ContextMenuTrigger>
        {(canEdit || hasWorkflowEndpoints) && (
          <ContextMenuContent>
            {canEdit && (
              <>
                <ContextMenuItem onClick={startRename}>
                  <Pencil size={12} className="shrink-0" />
                  Rename
                </ContextMenuItem>
                <ContextMenuItem onClick={startNewSubFolder}>
                  <FolderPlus size={12} className="shrink-0" />
                  New Subfolder
                </ContextMenuItem>
                <ContextMenuItem onClick={() => duplicateFolder.mutate(folder.id)}>
                  <Copy size={12} className="shrink-0" />
                  Duplicate
                </ContextMenuItem>
              </>
            )}
            {hasGetEndpoints && (
              <ContextMenuItem onClick={checkFolder}>
                <ListChecks size={12} className="shrink-0" />
                Check folder
              </ContextMenuItem>
            )}
            {hasWorkflowEndpoints && (
              <ContextMenuItem onClick={startWorkflowFromFolder}>
                <Workflow size={12} className="shrink-0" />
                New workflow from folder
              </ContextMenuItem>
            )}
            {canEdit && (
              <>
                <ContextMenuItem onClick={() => setIsMoveDialogOpen(true)}>
                  <FolderInput size={12} className="shrink-0" />
                  Move to…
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
        )}
      </ContextMenu>

      {expanded && (
        <div
          className={cn('border-l border-border pl-px', depth < 3 && 'ml-5.5', depth === 3 && 'ml-2')}
          role="group"
          aria-label={`${folder.name} contents`}
        >
          {(forceExpand
            ? sortedChildren.filter((child) => subtreeHasEndpoint(child.id, () => true, childrenOf, endpointsInFolder))
            : sortedChildren
          ).map((child) => (
            <FolderRow
              key={child.id}
              folder={child}
              depth={depth + 1}
              childrenOf={childrenOf}
              endpointsInFolder={endpointsInFolder}
              allFolders={allFolders}
              invalidDropIds={invalidDropIds}
              dragOverFolderId={dragOverFolderId}
              dragOverPosition={dragOverPosition}
              activeTabId={activeTabId}
              projectId={projectId}
              canEdit={canEdit}
              onOpenEndpoint={onOpenEndpoint}
              onEditEndpoint={onEditEndpoint}
              onEndpointDeleted={onEndpointDeleted}
              onAddEndpoint={onAddEndpoint}
              forceExpand={forceExpand}
              filterQuery={filterQuery}
              activeTreeitemId={activeTreeitemId}
              onFocusTreeitem={onFocusTreeitem}
            />
          ))}

          {!forceExpand && !isCreatingSubFolder && sortedChildren.length === 0 && sortedEndpoints.length === 0 && (
            <p className="h-7 px-2 flex items-center text-[10px] text-muted-foreground italic">Empty folder</p>
          )}

          {canEdit && isCreatingSubFolder && (
            <input
              autoFocus
              className="h-7 px-2 w-full text-xs bg-background border border-border rounded-sm placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
              placeholder="Subfolder name…"
              value={newSubFolderName}
              onChange={(e) => setNewSubFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitNewSubFolder() }
                if (e.key === 'Escape') { e.preventDefault(); setIsCreatingSubFolder(false); setNewSubFolderName('') }
              }}
              onBlur={commitNewSubFolder}
              aria-label="New subfolder name"
            />
          )}

          <SortableContext items={endpointIds} strategy={verticalListSortingStrategy}>
            {sortedEndpoints.map((ep) => (
              <EndpointRow
                key={ep.id}
                endpoint={ep}
                isActive={activeTabId === ep.id}
                canEdit={canEdit}
                onOpen={onOpenEndpoint}
                onEdit={onEditEndpoint}
                onDeleted={onEndpointDeleted}
                treeLevel={depth + 2}
                filterQuery={filterQuery}
                activeTreeitemId={activeTreeitemId}
                onFocusTreeitem={onFocusTreeitem}
              />
            ))}
          </SortableContext>
        </div>
      )}

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder</AlertDialogTitle>
            <AlertDialogDescription>
              Delete folder &ldquo;{folder.name}&rdquo;?
              {descendantEndpointCount > 0 ? (
                <>
                  {' '}{descendantEndpointCount} endpoint{descendantEndpointCount === 1 ? '' : 's'}
                  {descendantFolders.length > 0 ? ' (including sub-folders)' : ''} will be moved to the root level.
                </>
              ) : (
                ' No endpoints will be affected.'
              )}
              {descendantFolders.length > 0 && (
                <>
                  {' '}
                  {descendantFolders.length} sub-folder{descendantFolders.length === 1 ? '' : 's'}
                  {' '}({formatDescendantNames(descendantFolders)}) will be permanently deleted.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDelete}
              disabled={deleteFolder.isPending}
            >
              {deleteFolder.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isMoveDialogOpen} onOpenChange={setIsMoveDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-medium">
              Move &ldquo;{folder.name}&rdquo; to…
            </DialogTitle>
          </DialogHeader>
          {isMoveDeadEnd ? (
            <DialogDescription className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Tooltip>
                <TooltipTrigger
                  className="inline-flex h-6 w-6 -ml-1.5 items-center justify-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Why there is no folder to move into"
                >
                  <FolderPlus size={12} aria-hidden />
                </TooltipTrigger>
                <TooltipContent side="bottom" align="start" className="max-w-sm">
                  No other folders exist to move this into — it's already at the root.
                </TooltipContent>
              </Tooltip>
              No other folders
              <span className="sr-only">No other folders exist to move this into — it's already at the root.</span>
            </DialogDescription>
          ) : (
            <FolderTreePicker
              folders={moveTargetFolders}
              value={folder.parent_id}
              onChange={handleMoveTo}
              defaultOpen
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
