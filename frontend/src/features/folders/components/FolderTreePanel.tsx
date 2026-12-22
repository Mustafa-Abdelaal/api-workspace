import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type WheelEvent } from 'react'
import { toast } from 'sonner'
import { Globe, FolderPlus, Folder as FolderIcon, Plus } from 'lucide-react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { AmbientTexture } from '@/components/AmbientTexture'
import { Skeleton } from '@/components/ui/skeleton'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useCreateFolder, useUpdateFolder } from '@/features/folders/queries/useFolderMutations'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useMoveEndpoint } from '@/features/endpoints/queries/useMoveEndpoint'
import { useProjectHasIntegration } from '@/features/projects/queries/useProjectIntegrations'
import { useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { playUndo } from '@/lib/sakuga/playUndo'
import { useSyncPushEffect } from '@/lib/sakuga/useSyncPushEffect'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import {
  subtreeHasEndpoint,
  descendantIds,
  resolveDropPosition,
  computeFolderMoveTarget,
  endpointDropFolderId,
  isLockedEndpointMove,
  ROOT_DROP_ID,
  type FolderDropPosition,
} from '@/lib/folderTree'
import { FolderRow } from './FolderRow'
import { CollapseAllFoldersButton } from './CollapseAllFoldersButton'
import { useSidebarFoldersStore } from '@/lib/sidebarFolders'
import { useAuthStore } from '@/lib/authStore'
import { EndpointRow } from '@/features/endpoints/components/EndpointRow'
import { EndpointSelectionBar } from '@/features/endpoints/components/EndpointSelectionBar'
import { EndpointFormModal } from '@/features/endpoints/components/EndpointFormModal'
import { MethodBadge } from '@/components/MethodBadge'
import { cn } from '@/lib/utils'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { SidebarFilterInput } from './SidebarFilterInput'
import { SidebarReadinessChip } from './SidebarReadinessChip'
import { matchesSidebarFilter } from '@/lib/endpointSearch'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'

function RootDropZone() {
  const { setNodeRef, isOver } = useDroppable({ id: ROOT_DROP_ID })
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'min-h-[4px] rounded-sm transition-colors',
        isOver && 'bg-blue-500/20 dark:bg-blue-400/20 ring-2 ring-inset ring-blue-500 dark:ring-blue-400',
      )}
    />
  )
}

/** The nearest ancestor of `el` that really scrolls vertically (the sidebar, for the tree). */
function verticalScroller(el: HTMLElement): HTMLElement | null {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node
  }
  return null
}

// dnd-kit's default screen-reader announcements name the dragged/target item by its raw
// ULID ("Draggable item 01m08a5x0... was dropped") — meaningless to a screen-reader user.
// Resolves an id to a human label for the `announcements` prop below.
function describeDragItem(id: string, folders: Folder[], endpoints: Endpoint[]): string {
  const folder = folders.find((f) => f.id === id)
  if (folder) return `Folder ${folder.name}`
  const endpoint = endpoints.find((e) => e.id === id)
  if (endpoint) return `Endpoint ${endpoint.name ?? endpoint.path}`
  return 'Item'
}

interface FolderTreePanelProps {
  projectId: string
  canEdit: boolean
}

export function FolderTreePanel({ projectId, canEdit }: FolderTreePanelProps) {
  const { data: folders, isLoading: foldersLoading, isError: foldersError } = useFolderList(projectId)
  const { data: endpoints, isLoading: endpointsLoading, isError: endpointsError } = useEndpointList(projectId)
  const isError = foldersError || endpointsError

  const activeTabId = useUIStore((s) => s.activeTabId)
  const openTab = useUIStore((s) => s.openTab)
  const openPreviewTab = useUIStore((s) => s.openPreviewTab)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const closeEndpointTabs = useUIStore((s) => s.closeEndpointTabs)
  const initDraft = useUIStore((s) => s.initDraft)

  const { data: defaultHeaders } = useProjectDefaultHeaders(projectId)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEndpoint, setEditingEndpoint] = useState<Endpoint | undefined>(undefined)
  const [modalDefaultFolderId, setModalDefaultFolderId] = useState<string | null>(null)
  const [isCreatingRootFolder, setIsCreatingRootFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const newFolderButtonRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(isCreatingRootFolder, newFolderButtonRef)
  const [activeEndpoint, setActiveEndpoint] = useState<Endpoint | null>(null)
  // In the store, not local state, so the Resources section (`ResourcePanel`) can apply the same
  // filter. Cleared when this panel unmounts (project collapsed, sidebar drawer closed), as local
  // state would have been, so a filter whose input is gone never keeps narrowing the Resources.
  const filterQuery = useUIStore((s) => s.sidebarFilterQueries[projectId] ?? '')
  const setSidebarFilterQuery = useUIStore((s) => s.setSidebarFilterQuery)
  const setFilterQuery = useCallback(
    (query: string) => setSidebarFilterQuery(projectId, query),
    [projectId, setSidebarFilterQuery],
  )
  useEffect(() => () => setFilterQuery(''), [setFilterQuery])
  // The readiness count the Integrations tab applied to this project (SYNC-READINESS-FILTER-TREE):
  // a second, id-based narrowing that combines with the typed filter.
  const readinessFilter = useUIStore((s) => s.sidebarReadinessFilters[projectId])
  const setSidebarReadinessFilter = useUIStore((s) => s.setSidebarReadinessFilter)
  const readinessIds = readinessFilter?.ids
  const searchInputRef = useRef<HTMLInputElement>(null)

  const sidebarSearchTrigger = useUIStore((s) => s.sidebarSearchTrigger)
  const isSelectedProject = useUIStore((s) => s.selectedProjectId === projectId)
  // The counter only grows, so a panel that mounts after an earlier Ctrl+K (a project expanded
  // later, the narrow-width drawer) must not replay it — only presses made while mounted
  // count, and only in the selected project's panel when several projects are expanded.
  const handledSearchTriggerRef = useRef(sidebarSearchTrigger)
  useEffect(() => {
    if (sidebarSearchTrigger === handledSearchTriggerRef.current) return
    handledSearchTriggerRef.current = sidebarSearchTrigger
    if (!isSelectedProject) return
    // The filter box is always mounted, so the shortcut only has to focus it.
    searchInputRef.current?.focus()
  }, [sidebarSearchTrigger, isSelectedProject])

  // Search everywhere's "New folder": a pending request for this project, which also covers a
  // tree that mounts after the press (the command expands a collapsed project first). Cleared
  // once used so it never replays.
  const hasPendingNewFolder = useUIStore((s) => s.pendingNewFolderProjectId === projectId)
  const clearPendingNewFolder = useUIStore((s) => s.clearPendingNewFolder)
  useEffect(() => {
    if (!hasPendingNewFolder) return
    clearPendingNewFolder()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to a cross-panel store request (the palette's New folder), not a render-driven derivation
    if (canEdit) setIsCreatingRootFolder(true)
  }, [hasPendingNewFolder, canEdit, clearPendingNewFolder])

  const createFolder = useCreateFolder(projectId)
  const updateFolder = useUpdateFolder(projectId)
  const moveEndpoint = useMoveEndpoint()
  // A source-managed endpoint's folder comes from the code (ADR 038 §2): it can be reordered
  // within its folder, never dropped into another one. Folder rows themselves stay movable.
  const projectSynced = useProjectHasIntegration(projectId)
  const isPlacementLocked = (endpoint: Endpoint) => projectSynced && !!endpoint.source

  // KeyboardSensor is required, not optional polish: dnd-kit unconditionally announces
  // "to pick up a draggable item, press the space bar" to screen readers via the drag
  // handle's aria-describedby, and registering it is what makes that promise true. It
  // also activates the `announcements` written below, which are otherwise unreachable.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const isLoading = foldersLoading || endpointsLoading

  // Audit 2026-08-17 §5 P2 "O(n²) by construction" — `childrenOf`/`endpointsInFolder`
  // used to re-filter the entire folders/endpoints array on every call, and `FolderRow`
  // calls each 2-3x per row. Built once per `folders`/`endpoints` change instead, so a
  // lookup is O(1) regardless of tree depth/width.
  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Folder[]>()
    for (const f of folders ?? []) {
      const siblings = map.get(f.parent_id)
      if (siblings) siblings.push(f)
      else map.set(f.parent_id, [f])
    }
    for (const siblings of map.values()) siblings.sort((a, b) => a.order - b.order)
    return map
  }, [folders])

  const childrenOf = useCallback(
    (parentId: string | null) => childrenByParent.get(parentId) ?? [],
    [childrenByParent],
  )

  const rootFolders = childrenOf(null)

  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null)
  const [overInvalid, setOverInvalid] = useState(false)
  // Which third of the currently-hovered folder row the dragged item's center sits over
  // (audit §5 P1 — a folder drag used to only ever re-parent). `null` whenever nothing
  // folder-shaped is being hovered (an endpoint row, the root zone, or no drag at all).
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null)
  const [dragOverPosition, setDragOverPosition] = useState<FolderDropPosition | null>(null)
  const invalidDropIds = useMemo(
    () => (draggedFolderId ? descendantIds(draggedFolderId, folders ?? []) : new Set<string>()),
    [draggedFolderId, folders],
  )

  const announcements: Announcements = useMemo(
    () => ({
      onDragStart: ({ active }) =>
        `Picked up ${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])}.`,
      onDragOver: ({ active, over }) => {
        if (!over) return `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} is no longer over a droppable area.`
        // The red overlay's hint, said aloud too (A11Y-07).
        const dragged = (endpoints ?? []).find((e) => e.id === active.id)
        const locked = !!dragged && isLockedEndpointMove(dragged, over.id as string, projectSynced && !!dragged.source, folders ?? [], endpoints ?? [])
        return `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} is over ${describeDragItem(over.id as string, folders ?? [], endpoints ?? [])}.${locked ? ' Can’t move here: its folder is managed by sync.' : ''}`
      },
      onDragEnd: ({ active, over }) =>
        over
          ? `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} was dropped on ${describeDragItem(over.id as string, folders ?? [], endpoints ?? [])}.`
          : `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} was dropped.`,
      onDragCancel: ({ active }) =>
        `Dragging ${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} was cancelled.`,
    }),
    [folders, endpoints, projectSynced],
  )

  const isFiltering = filterQuery.trim().length > 0 || readinessFilter !== undefined

  // Opens the folders around the active tab's endpoint: once when the tab changes (or the lists
  // first load), and again only if the endpoint's folder path changes. Never on filtering or a
  // plain refetch, so what the user closed stays closed. Reads the unfiltered lists.
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const revealedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!folders || !endpoints) return
    const endpoint = endpoints.find((e) => e.id === activeTabId)
    if (!endpoint) {
      revealedRef.current = null
      return
    }
    const path = new Set<string>()
    let folderId = endpoint.folder_id
    while (folderId !== null && !path.has(folderId)) {
      path.add(folderId)
      folderId = folders.find((f) => f.id === folderId)?.parent_id ?? null
    }
    const revealed = `${userId}:${endpoint.id}:${[...path].join('/')}`
    if (revealedRef.current === revealed) return
    revealedRef.current = revealed
    for (const id of path) useSidebarFoldersStore.getState().setOpen(userId, projectId, id, true)
  }, [activeTabId, folders, endpoints, userId, projectId])

  const endpointsByFolder = useMemo(() => {
    const map = new Map<string, Endpoint[]>()
    for (const e of endpoints ?? []) {
      if (e.folder_id === null) continue
      const siblings = map.get(e.folder_id)
      if (siblings) siblings.push(e)
      else map.set(e.folder_id, [e])
    }
    return map
  }, [endpoints])

  const endpointsInFolder = useCallback(
    (folderId: string) => {
      const all = endpointsByFolder.get(folderId) ?? []
      if (!isFiltering) return all
      return all.filter((e) => matchesSidebarFilter(e, filterQuery, readinessIds))
    },
    [endpointsByFolder, isFiltering, filterQuery, readinessIds],
  )

  const ungroupedEndpoints = [...(endpoints ?? [])]
    .filter((e) => e.folder_id === null)
    .filter((e) => !isFiltering || matchesSidebarFilter(e, filterQuery, readinessIds))
    .sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at))

  // Folders actually rendered — same predicate the render loop below applies, shared here
  // so the empty-state check reflects what's on screen instead of the unfiltered folder
  // count (2026-08-20 UX audit P2-4: a no-match filter used to fall back to the true-empty
  // "No endpoints yet." message instead of naming the query).
  const visibleRootFolders = isFiltering
    ? rootFolders.filter((folder) => subtreeHasEndpoint(folder.id, () => true, childrenOf, endpointsInFolder))
    : rootFolders

  const ungroupedIds = ungroupedEndpoints.map((e) => e.id)

  // Roving tabindex for the sidebar's `role="tree"` (audit 2026-08-17 §5 P1 "no tree
  // semantics anywhere in the sidebar") — exactly one `role="treeitem"` in the whole tree
  // is a Tab stop at a time; every other one is `tabIndex={-1}` and reached via the
  // delegated keydown handler below instead. `FolderRow`/`EndpointRow` read this id and
  // report focus back into it via `onFocusTreeitem` so a click/Tab-in stays in sync with
  // later arrow-key navigation. Deliberately scoped to the toggle/open buttons only — the
  // drag handle and row action buttons keep their existing, already-audited focusability.
  const [activeTreeitemId, setActiveTreeitemId] = useState<string | null>(null)
  const treeRef = useRef<HTMLDivElement>(null)
  useSyncPushEffect(projectId, endpoints, treeRef)

  useEffect(() => {
    const stillExists =
      activeTreeitemId !== null &&
      ((folders ?? []).some((f) => f.id === activeTreeitemId) || (endpoints ?? []).some((e) => e.id === activeTreeitemId))
    if (stillExists) return
    const fallback = rootFolders[0]?.id ?? ungroupedEndpoints[0]?.id ?? null
    setActiveTreeitemId(fallback) // eslint-disable-line react-hooks/set-state-in-effect -- repairs the roving id when its target folder/endpoint is gone or on first load; no cycle risk, guarded by stillExists
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rootFolders/ungroupedEndpoints are derived from folders/endpoints each render; those are the real deps
  }, [folders, endpoints, activeTreeitemId])

  const handleFocusTreeitem = useCallback((id: string) => setActiveTreeitemId(id), [])

  // Centralizes ArrowUp/Down/Left/Right/Home/End for every `role="treeitem"` in the tree
  // in one delegated handler instead of one per row — collapsed folders' children simply
  // aren't in the DOM (see FolderRow's `{expanded && (...)}`), so a plain DOM-order query
  // for `[role="treeitem"]` already is exactly "the visible items in tree order," with no
  // separate expansion-state bookkeeping needed here.
  function handleTreeKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!treeRef.current) return
    const item = (e.target as HTMLElement).closest('[role="treeitem"]') as HTMLElement | null
    if (!item) return
    const items = Array.from(treeRef.current.querySelectorAll<HTMLElement>('[role="treeitem"]'))
    const idx = items.indexOf(item)
    if (idx === -1) return
    const level = Number(item.getAttribute('aria-level') ?? '1')

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        items[idx + 1]?.focus()
        break
      case 'ArrowUp':
        e.preventDefault()
        // From the first row, go back up to the filter box (mirrors the
        // command palette's ArrowUp on its first result).
        if (idx === 0 && searchInputRef.current) searchInputRef.current.focus()
        else items[idx - 1]?.focus()
        break
      case 'Home':
        e.preventDefault()
        items[0]?.focus()
        break
      case 'End':
        e.preventDefault()
        items[items.length - 1]?.focus()
        break
      case 'ArrowRight': {
        const expandedAttr = item.getAttribute('aria-expanded')
        if (expandedAttr === 'false') {
          e.preventDefault()
          item.click()
        } else if (expandedAttr === 'true') {
          const next = items[idx + 1]
          if (next && Number(next.getAttribute('aria-level') ?? '1') > level) {
            e.preventDefault()
            next.focus()
          }
        }
        break
      }
      case 'ArrowLeft': {
        const expandedAttr = item.getAttribute('aria-expanded')
        if (expandedAttr === 'true') {
          e.preventDefault()
          item.click()
        } else {
          for (let i = idx - 1; i >= 0; i--) {
            if (Number(items[i].getAttribute('aria-level') ?? '1') < level) {
              e.preventDefault()
              items[i].focus()
              break
            }
          }
        }
        break
      }
      case 'Escape':
        // Ignore Escape from a text field inside a row (the rename input): there it only
        // cancels the rename, and the selection must survive.
        if ((e.target as HTMLElement).closest('input, textarea')) break
        // Nothing picked: leave Escape to other uses (e.g. the filter box above the tree).
        if (useEndpointSelection.getState().ids.length === 0) break
        e.preventDefault()
        useEndpointSelection.getState().clear()
        break
    }
  }

  function handleOpenEndpoint(endpoint: Endpoint) {
    openPreviewTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
  }

  function handleEditEndpoint(endpoint: Endpoint) {
    setEditingEndpoint(endpoint)
    setModalDefaultFolderId(null)
    setIsModalOpen(true)
  }

  function handleEndpointDeleted(id: string) {
    closeEndpointTabs(id)
  }

  function handleAddEndpoint(folderId: string | null = null) {
    setEditingEndpoint(undefined)
    setModalDefaultFolderId(folderId)
    setIsModalOpen(true)
  }

  function handleModalSaved(endpoint: Endpoint) {
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
    if (!editingEndpoint && defaultHeaders && defaultHeaders.length > 0) {
      initDraft(endpoint.id, {
        method: endpoint.method,
        url: endpoint.path,
        headers: defaultHeaders.map((h) => ({
          id: crypto.randomUUID(),
          key: h.key,
          value: h.value,
          enabled: true,
        })),
      })
    }
  }

  // Keyboard path from the filter input into its results (filter -> open is the power-user
  // loop). DOM order is tree order, and a filter force-expands every matching folder, so the
  // first `treeitem` is the first visible row. Endpoint items carry no `aria-expanded`
  // (folders do), which is how "first match" skips folder headers when filtering.
  function focusFirstResult() {
    treeRef.current?.querySelector<HTMLElement>(
      isFiltering ? '[role="treeitem"]:not([aria-expanded])' : '[role="treeitem"]'
    )?.focus()
  }

  function openFirstResult() {
    if (!isFiltering) return
    treeRef.current?.querySelector<HTMLElement>('[role="treeitem"]:not([aria-expanded])')?.click()
  }

  function commitNewRootFolder() {
    const name = newFolderName.trim()
    if (!name) { setIsCreatingRootFolder(false); return }
    createFolder.mutate(
      // Matches the order scheme every other folder-placing write path uses (drag/drop,
      // `handleMoveTo`, `commitNewSubFolder`) — `rootFolders.length` disagreed with
      // `max(order) + 1` once a re-parent or sibling-insert left a gap or a duplicate,
      // letting a new root folder land mid-list instead of at the true end.
      { name, parent_id: null, order: rootFolders.length > 0 ? Math.max(...rootFolders.map((f) => f.order)) + 1 : 0 },
      {
        onSuccess: () => {
          setNewFolderName('')
          setIsCreatingRootFolder(false)
        },
        onError: () => setIsCreatingRootFolder(false),
      },
    )
  }

  // Shared by handleDragOver (visual indicator) and handleDragEnd (the actual write) so
  // the two can never disagree about which band the pointer is in. Returns `null` when
  // `over` isn't a folder row at all (an endpoint row, or nothing).
  function resolveHoveredFolder(
    event: DragMoveEvent | DragOverEvent | DragEndEvent,
  ): { folder: Folder; position: FolderDropPosition } | null {
    const overId = event.over?.id as string | undefined
    const overFolder = overId ? (folders ?? []).find((f) => f.id === overId) : undefined
    if (!overFolder || !event.over) return null

    const activeRect = event.active.rect.current.translated
    if (!activeRect) return { folder: overFolder, position: 'inside' }

    const relativeY = (activeRect.top + activeRect.height / 2 - event.over.rect.top) / event.over.rect.height
    return { folder: overFolder, position: resolveDropPosition(relativeY) }
  }

  // A tree row's element by its folder or endpoint id; the effects play on it, never on the DragOverlay.
  function treeRow(id: string): HTMLElement | null {
    return treeRef.current?.querySelector<HTMLElement>(`[data-tree-row="${id}"]`) ?? null
  }

  // The wheel pushing past either end of the scrolling sidebar bumps it (scroll-bump; the rate limit is the effect's own).
  function handleTreeWheel(e: WheelEvent<HTMLDivElement>) {
    const { animeLevel, animeSound } = useUIStore.getState()
    if (animeLevel === 'off' && !animeSound) return
    const scroller = verticalScroller(e.currentTarget)
    if (!scroller) return
    if (e.deltaY < 0 && scroller.scrollTop <= 0) void playEffect(scroller, 'scroll-bump', { edge: 'top' })
    else if (e.deltaY > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) {
      void playEffect(scroller, 'scroll-bump', { edge: 'bottom' })
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setOverInvalid(false)
    setDragOverFolderId(null)
    setDragOverPosition(null)
    const draggedId = event.active.id as string
    void playEffect(treeRow(draggedId), 'row-pickup')
    const draggedFolder = (folders ?? []).find((f) => f.id === draggedId)
    if (draggedFolder) {
      setDraggedFolderId(draggedId)
      setActiveEndpoint(null)
      return
    }
    setDraggedFolderId(null)
    const dragged = (endpoints ?? []).find((e) => e.id === draggedId)
    setActiveEndpoint(dragged ?? null)
  }

  function handleDragOver(event: DragMoveEvent | DragOverEvent) {
    const overId = event.over?.id as string | undefined
    if (!draggedFolderId) {
      setOverInvalid(
        !!activeEndpoint && !!overId
          && isLockedEndpointMove(activeEndpoint, overId, isPlacementLocked(activeEndpoint), folders ?? [], endpoints ?? []),
      )
      return
    }
    const hovered = resolveHoveredFolder(event)
    if (!hovered) {
      setOverInvalid(!!overId && invalidDropIds.has(overId))
      setDragOverFolderId(null)
      setDragOverPosition(null)
      return
    }
    // Per computeFolderMoveTarget's contract, the resulting parent is either the hovered
    // folder itself ('inside') or that folder's own parent ('before'/'after') — and since
    // `invalidDropIds` (self + every descendant at any depth) is closed under "descendant
    // of a descendant", the hovered folder's id alone is a sufficient invalidity check for
    // all three positions: a folder can only be a descendant if its parent is too.
    setOverInvalid(invalidDropIds.has(hovered.folder.id))
    setDragOverFolderId(hovered.folder.id)
    setDragOverPosition(hovered.position)
  }

  function handleDragEnd(event: DragEndEvent) {
    const wasFolderDrag = draggedFolderId !== null
    setActiveEndpoint(null)
    setDraggedFolderId(null)
    setOverInvalid(false)
    setDragOverFolderId(null)
    setDragOverPosition(null)
    const { active, over } = event
    if (!over || active.id === over.id) return

    const draggedId = active.id as string
    const overId = over.id as string
    // Where the dropped row lands: the row it was dropped on (the root strip has none, so the dragged row itself),
    // read before any move re-renders the tree.
    const landing = treeRow(overId) ?? treeRow(draggedId)

    if (wasFolderDrag) {
      const draggedFolder = (folders ?? []).find((f) => f.id === draggedId)
      if (!draggedFolder) return

      let newParentId: string | null
      let newOrder: number
      if (overId === ROOT_DROP_ID) {
        // The root zone is a single 4px strip, not a row with bands of its own — a drop
        // here always means "append to the end of the root list", same as before. Sibling
        // insertion at the root happens by dropping onto another root folder's own row.
        newParentId = null
        const rootSiblings = (folders ?? []).filter((f) => f.parent_id === null && f.id !== draggedId)
        newOrder = rootSiblings.length > 0 ? Math.max(...rootSiblings.map((f) => f.order)) + 1 : 0
      } else {
        const hovered = resolveHoveredFolder(event)
        if (!hovered) return // Dropped over something that isn't a valid folder target (e.g. an endpoint row).
        const target = computeFolderMoveTarget(draggedId, hovered.folder, hovered.position, folders ?? [])
        newParentId = target.parent_id
        newOrder = target.order
      }

      // The actual guard against a self/descendant reparent — FolderRow's `useDroppable`
      // is deliberately left enabled (see its own comment) so an invalid target still gets
      // visual feedback via `isInvalidTarget`, so this check, not a disabled droppable, is
      // what prevents the drop from completing.
      if (newParentId !== null && descendantIds(draggedId, folders ?? []).has(newParentId)) return

      // Only an actual re-parent (whether via the middle band or a before/after drop into
      // a different parent's sibling list) is a "silent restructuring" worth an Undo — a
      // same-parent sibling reorder is the routine, already-legible reorder every
      // drag-sortable list in the app supports (mirrors the identical distinction the
      // endpoint move path below already draws).
      const movedParent = newParentId !== draggedFolder.parent_id
      const previousParentId = draggedFolder.parent_id
      const previousOrder = draggedFolder.order

      updateFolder.mutate(
        { id: draggedId, payload: { parent_id: newParentId, order: newOrder } },
        movedParent
          ? {
              onSuccess: () => {
                toast.success(`Moved "${draggedFolder.name}" to ${(folders ?? []).find((f) => f.id === newParentId)?.name ?? 'root'}`, {
                  action: {
                    label: 'Undo',
                    onClick: (event) => {
                      playUndo(event)
                      updateFolder.mutate({
                        id: draggedId,
                        payload: { parent_id: previousParentId, order: previousOrder },
                      })
                    },
                  },
                })
              },
            }
          : undefined,
      )
      void playEffect(landing, 'row-drop')
      return
    }

    const dragged = (endpoints ?? []).find((e) => e.id === draggedId)
    if (!dragged) return

    const allFolderIds = new Set((folders ?? []).map((f) => f.id))

    const newFolderId = endpointDropFolderId(overId, dragged.folder_id, folders ?? [], endpoints ?? [])

    if (isLockedEndpointMove(dragged, overId, isPlacementLocked(dragged), folders ?? [], endpoints ?? [])) {
      toast(`"${dragged.name ?? dragged.path}" stays in its folder`, {
        description: 'It’s managed by sync: its folder comes from the code, and every push files it there.',
      })
      return
    }

    const group = (endpoints ?? [])
      .filter((e) => e.folder_id === newFolderId && e.id !== draggedId)
      .sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at))

    let newOrder: number
    if (allFolderIds.has(overId) || overId === ROOT_DROP_ID) {
      newOrder = group.length > 0 ? group[group.length - 1].order + 1 : 0
    } else {
      const overEndpoint = (endpoints ?? []).find((e) => e.id === overId)
      if (overEndpoint && overEndpoint.folder_id === newFolderId) {
        const overIndex = group.findIndex((e) => e.id === overId)
        if (dragged.folder_id === newFolderId) {
          const sameGroup = (endpoints ?? [])
            .filter((e) => e.folder_id === newFolderId)
            .sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at))
          const oldIndex = sameGroup.findIndex((e) => e.id === draggedId)
          const newIndex = sameGroup.findIndex((e) => e.id === overId)
          if (oldIndex !== -1 && newIndex !== -1) {
            const reordered = arrayMove(sameGroup, oldIndex, newIndex)
            newOrder = reordered.findIndex((e) => e.id === draggedId)
          } else {
            newOrder = group.length
          }
        } else {
          newOrder = overIndex >= 0 ? overIndex : group.length
        }
      } else {
        newOrder = group.length > 0 ? group[group.length - 1].order + 1 : 0
      }
    }

    // Only a real folder change is a "silent restructuring" worth an Undo — a same-folder
    // reorder is the routine, already-legible drag-and-drop reorder every list in the app
    // supports, not the surprise-reparent this audit finding targets.
    const movedFolders = newFolderId !== dragged.folder_id
    const previousFolderId = dragged.folder_id
    const previousOrder = dragged.order

    moveEndpoint.mutate(
      { id: draggedId, projectId, folder_id: newFolderId, order: newOrder },
      movedFolders
        ? {
            onSuccess: () => {
              toast.success(`Moved "${dragged.name ?? dragged.path}" to ${(folders ?? []).find((f) => f.id === newFolderId)?.name ?? 'root'}`, {
                action: {
                  label: 'Undo',
                  onClick: (event) => {
                    playUndo(event)
                    moveEndpoint.mutate({
                      id: draggedId,
                      projectId,
                      folder_id: previousFolderId,
                      order: previousOrder,
                    })
                  },
                },
              })
            },
          }
        : undefined,
    )
    void playEffect(landing, 'row-drop')
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      // dnd-kit fires onDragOver only when the hovered droppable changes, so without this the
      // band indicator froze at whichever band the pointer entered the row through.
      onDragMove={handleDragOver}
      onDragEnd={handleDragEnd}
      accessibility={{ announcements }}
    >
      <div className="flex flex-col">
        {/* Header */}
        <div className="px-2 py-1.5 flex items-center justify-between shrink-0 border-b border-border/40">
          <span className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">
            <Globe size={10} />
            Endpoints
          </span>
          <span className="flex gap-0.5">
            <CollapseAllFoldersButton
              projectId={projectId}
              isFiltering={isFiltering}
              onCollapse={() => setActiveTreeitemId(rootFolders[0]?.id ?? null)}
            />
            {canEdit && (
              <button
                ref={newFolderButtonRef}
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
                onClick={() => { setIsCreatingRootFolder(true) }}
                aria-label="New folder"
                title="New folder"
                disabled={isCreatingRootFolder}
              >
                <FolderPlus size={12} />
              </button>
            )}
            {canEdit && (
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
                onClick={() => handleAddEndpoint(null)}
                aria-label="New endpoint"
                title="New endpoint"
              >
                <Plus size={13} />
              </button>
            )}
          </span>
        </div>

        <SidebarFilterInput
          value={filterQuery}
          onChange={setFilterQuery}
          inputRef={searchInputRef}
          onArrowDown={focusFirstResult}
          onEnter={openFirstResult}
        />

        <SidebarReadinessChip projectId={projectId} />

        <div
          ref={treeRef}
          role="tree"
          aria-label="Endpoints and folders"
          aria-multiselectable={canEdit || undefined}
          onKeyDown={handleTreeKeyDown}
          onWheel={handleTreeWheel}
          className="relative isolate px-1 space-y-0.5 overflow-x-auto"
        >
          <AmbientTexture />
          {isLoading && (
            <>
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-4/5" />
              <Skeleton className="h-7 w-3/5" />
            </>
          )}

          {isError && (
            <p className="px-2 py-1 text-xs text-muted-foreground">Failed to load endpoints.</p>
          )}

          {!isLoading && !isError && (
            <>
              {/* Root folders — a distinct group from the ungrouped endpoints/inline-create
                  input below, so screen readers can tell the folder hierarchy apart from
                  the flat items that sit alongside it at the root level. */}
              {rootFolders.length > 0 && (
                <div role="group" aria-label="Folders">
                  {visibleRootFolders
                    .map((folder) => (
                      <FolderRow
                        key={folder.id}
                        folder={folder}
                        depth={0}
                        childrenOf={childrenOf}
                        endpointsInFolder={endpointsInFolder}
                        allFolders={folders ?? []}
                        invalidDropIds={invalidDropIds}
                        dragOverFolderId={dragOverFolderId}
                        dragOverPosition={dragOverPosition}
                        activeTabId={activeTabId}
                        projectId={projectId}
                        canEdit={canEdit}
                        onOpenEndpoint={handleOpenEndpoint}
                        onEditEndpoint={handleEditEndpoint}
                        onEndpointDeleted={handleEndpointDeleted}
                        onAddEndpoint={handleAddEndpoint}
                        forceExpand={isFiltering}
                        filterQuery={isFiltering ? filterQuery : undefined}
                        activeTreeitemId={activeTreeitemId}
                        onFocusTreeitem={handleFocusTreeitem}
                      />
                    ))}
                </div>
              )}

              {/* Inline new root folder */}
              {canEdit && isCreatingRootFolder && (
                <input
                  autoFocus
                  className="h-7 px-2 w-full text-xs bg-background border border-border rounded-sm placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
                  placeholder="Folder name…"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); commitNewRootFolder() }
                    if (e.key === 'Escape') { e.preventDefault(); setIsCreatingRootFolder(false); setNewFolderName('') }
                  }}
                  onBlur={commitNewRootFolder}
                  aria-label="New folder name"
                />
              )}

              {/* Ungrouped endpoints */}
              <SortableContext items={ungroupedIds} strategy={verticalListSortingStrategy}>
                {ungroupedEndpoints.map((endpoint) => (
                  <EndpointRow
                    key={endpoint.id}
                    endpoint={endpoint}
                    isActive={activeTabId === endpoint.id}
                    canEdit={canEdit}
                    onOpen={handleOpenEndpoint}
                    onEdit={handleEditEndpoint}
                    onDeleted={handleEndpointDeleted}
                    treeLevel={1}
                    filterQuery={isFiltering ? filterQuery : undefined}
                    activeTreeitemId={activeTreeitemId}
                    onFocusTreeitem={handleFocusTreeitem}
                  />
                ))}
              </SortableContext>

              {/* Root drop zone — visible drop target when dragging */}
              {(activeEndpoint || draggedFolderId) && <RootDropZone />}

              {visibleRootFolders.length === 0 && ungroupedEndpoints.length === 0 && !isCreatingRootFolder && (
                isFiltering ? (
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    No endpoints match &ldquo;{filterQuery || readinessFilter?.label}&rdquo;.{' '}
                    <button
                      className="text-primary underline underline-offset-2 hover:no-underline"
                      onClick={() => {
                        setFilterQuery('')
                        setSidebarReadinessFilter(projectId, null)
                      }}
                    >
                      Clear filter
                    </button>
                  </p>
                ) : (
                  <p className="px-2 py-1 text-xs text-muted-foreground">No endpoints yet.</p>
                )
              )}
            </>
          )}
        </div>

        {canEdit && <EndpointSelectionBar projectId={projectId} />}

        <EndpointFormModal
          projectId={projectId}
          endpoint={editingEndpoint}
          defaultFolderId={modalDefaultFolderId}
          open={isModalOpen}
          onOpenChange={setIsModalOpen}
          onSaved={handleModalSaved}
        />
      </div>

      <DragOverlay>
        {activeEndpoint && (
          // Hint kept `absolute`, out of the measured rect, as for the folder overlay below.
          <div className="relative">
            <div
              className={cn(
                'h-7 px-1 flex items-center gap-1 rounded-sm shadow-lg opacity-90 cursor-grabbing',
                overInvalid ? 'bg-red-500/10 text-red-700 dark:text-red-400' : 'bg-accent text-accent-foreground',
              )}
            >
              <div className="w-3" />
              <MethodBadge method={activeEndpoint.method} />
              {activeEndpoint.name ? (
                <span className="flex-1 truncate text-xs">{activeEndpoint.name}</span>
              ) : (
                <span className="flex-1 truncate font-mono text-xs text-muted-foreground">{activeEndpoint.path}</span>
              )}
            </div>
            {overInvalid && (
              <span className="absolute top-full inset-x-0 mt-1 text-[10px] text-red-700 dark:text-red-400 bg-background/90 rounded-sm px-1.5 py-0.5 shadow-sm">
                Managed by sync: its folder comes from the code
              </span>
            )}
          </div>
        )}
        {draggedFolderId && (() => {
          const draggedFolder = (folders ?? []).find((f) => f.id === draggedFolderId)
          if (!draggedFolder) return null
          return (
            // The hint is absolutely positioned so it stays out of the overlay's measured
            // rect: dnd-kit computes the drop band from that rect's center, and a hint in
            // the flow made it 51px tall (band read "after" over a row's middle) until a
            // later re-measure that onDragMove (fired only on pointer/scroll deltas) never saw.
            <div className="relative">
              <div
                className={cn(
                  'h-7 px-2 flex items-center gap-1.5 rounded-sm shadow-lg opacity-90 cursor-grabbing',
                  overInvalid ? 'bg-red-500/10 text-red-700 dark:text-red-400' : 'bg-accent text-accent-foreground',
                )}
              >
                <FolderIcon size={12} className="shrink-0" />
                <span className="flex-1 truncate text-xs">{draggedFolder.name}</span>
              </div>
              {overInvalid && (
                <span className="absolute top-full inset-x-0 mt-1 text-[10px] text-red-700 dark:text-red-400 bg-background/90 rounded-sm px-1.5 py-0.5 shadow-sm">
                  Can&rsquo;t drop a folder into itself or a sub-folder
                </span>
              )}
            </div>
          )
        })()}
      </DragOverlay>
    </DndContext>
  )
}
