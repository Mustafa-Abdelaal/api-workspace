import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Boxes, Globe, FolderPlus, Folder as FolderIcon, History, Plus, Search, X } from 'lucide-react'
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
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { Skeleton } from '@/components/ui/skeleton'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useCreateFolder, useUpdateFolder } from '@/features/folders/queries/useFolderMutations'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useMoveEndpoint } from '@/features/endpoints/queries/useMoveEndpoint'
import { useUIStore } from '@/lib/store'
import {
  subtreeHasEndpoint,
  descendantIds,
  resolveDropPosition,
  computeFolderMoveTarget,
  type FolderDropPosition,
} from '@/lib/folderTree'
import { FolderRow } from './FolderRow'
import { EndpointRow } from '@/features/endpoints/components/EndpointRow'
import { EndpointFormModal } from '@/features/endpoints/components/EndpointFormModal'
import { GlobalSearchResults, type GlobalSearchActionId } from '@/features/endpoints/components/GlobalSearchResults'
import { MethodBadge } from '@/components/MethodBadge'
import { cn } from '@/lib/utils'
import { matchesEndpointQuery } from '@/lib/endpointSearch'
import { activateEnvironment } from '@/features/variables/api'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'
import type { Project } from '@/types/project'
import type { Resource } from '@/types/resource'
import type { ScenarioSuite } from '@/types/scenario'
import type { Environment } from '@/types/variable'

const ROOT_DROP_ID = '__root__'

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
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const recentSearchQueries = useUIStore((s) => s.recentSearchQueries)
  const recordRecentSearchQuery = useUIStore((s) => s.recordRecentSearchQuery)
  const closeTab = useUIStore((s) => s.closeTab)
  const initDraft = useUIStore((s) => s.initDraft)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)
  const setActiveScenarioSuiteId = useUIStore((s) => s.setActiveScenarioSuiteId)
  const triggerOpenScenarioSuite = useUIStore((s) => s.triggerOpenScenarioSuite)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const triggerShortcutsDialog = useUIStore((s) => s.triggerShortcutsDialog)
  const setIsCreatingProject = useUIStore((s) => s.setIsCreatingProject)
  const queryClient = useQueryClient()

  const { data: defaultHeaders } = useProjectDefaultHeaders(projectId)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEndpoint, setEditingEndpoint] = useState<Endpoint | undefined>(undefined)
  const [modalDefaultFolderId, setModalDefaultFolderId] = useState<string | null>(null)
  const [isCreatingRootFolder, setIsCreatingRootFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [activeEndpoint, setActiveEndpoint] = useState<Endpoint | null>(null)
  const [showSearch, setShowSearch] = useState(false)
  const [filterQuery, setFilterQuery] = useState('')
  // Phase 6.2 P2-5 — 'project' (default, unchanged behavior) filters this panel's own
  // endpoint tree; 'global' swaps the tree for a flat cross-project result list covering
  // every one of the user's projects, not only already-expanded sidebar panels. Persisted
  // as a device preference (2026-08-22 UX audit follow-up) so a habitual global-search
  // user doesn't have to re-toggle it every time they reopen search.
  const searchScope = useUIStore((s) => s.sidebarSearchScope)
  const setSearchScope = useUIStore((s) => s.setSidebarSearchScope)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const globalSearchResultsRef = useRef<HTMLDivElement>(null)

  const sidebarSearchTrigger = useUIStore((s) => s.sidebarSearchTrigger)
  useEffect(() => {
    if (sidebarSearchTrigger === 0) return
    requestAnimationFrame(() => {
      setShowSearch(true)
      searchInputRef.current?.focus()
    })
  }, [sidebarSearchTrigger])

  // Ctrl+Shift+K — same as Ctrl+K but jumps straight to global (cross-project) scope,
  // skipping the toggle click (2026-08-22 UX audit follow-up, command-palette opportunity).
  const sidebarGlobalSearchTrigger = useUIStore((s) => s.sidebarGlobalSearchTrigger)
  useEffect(() => {
    if (sidebarGlobalSearchTrigger === 0) return
    setSearchScope('global')
    requestAnimationFrame(() => {
      setShowSearch(true)
      searchInputRef.current?.focus()
    })
  }, [sidebarGlobalSearchTrigger, setSearchScope])

  const createFolder = useCreateFolder(projectId)
  const updateFolder = useUpdateFolder(projectId)
  const moveEndpoint = useMoveEndpoint()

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
      onDragOver: ({ active, over }) =>
        over
          ? `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} is over ${describeDragItem(over.id as string, folders ?? [], endpoints ?? [])}.`
          : `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} is no longer over a droppable area.`,
      onDragEnd: ({ active, over }) =>
        over
          ? `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} was dropped on ${describeDragItem(over.id as string, folders ?? [], endpoints ?? [])}.`
          : `${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} was dropped.`,
      onDragCancel: ({ active }) =>
        `Dragging ${describeDragItem(active.id as string, folders ?? [], endpoints ?? [])} was cancelled.`,
    }),
    [folders, endpoints],
  )

  const isFiltering = filterQuery.trim().length > 0
  const isGlobalSearch = showSearch && searchScope === 'global' && isFiltering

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
      return all.filter((e) => matchesEndpointQuery(e, filterQuery))
    },
    [endpointsByFolder, isFiltering, filterQuery],
  )

  const ungroupedEndpoints = [...(endpoints ?? [])]
    .filter((e) => e.folder_id === null)
    .filter((e) => !isFiltering || matchesEndpointQuery(e, filterQuery))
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
        items[idx - 1]?.focus()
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
    }
  }

  function handleOpenEndpoint(endpoint: Endpoint) {
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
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
    closeTab(id)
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

  function closeSearch(recordQuery = false) {
    if (recordQuery && searchScope === 'global' && filterQuery.trim()) {
      recordRecentSearchQuery(filterQuery)
    }
    setShowSearch(false)
    setFilterQuery('')
    // Deliberately does not reset searchScope — it's a persisted device preference now
    // (2026-08-22 UX audit follow-up), not per-session state, so it should carry over the
    // next time search opens rather than always falling back to 'project'.
  }

  function handleGlobalEndpointSelect(endpoint: Endpoint, project: Project) {
    setSelectedProject(project.id)
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId: project.id })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId: project.id,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
    closeSearch(true)
  }

  function handleGlobalResourceSelect(resource: Resource, project: Project) {
    setSelectedProject(project.id)
    openResourceFieldManager(resource.id)
    closeSearch(true)
  }

  function handleGlobalWorkflowSelect(suite: ScenarioSuite, project: Project) {
    setSelectedProject(project.id)
    setActiveScenarioSuiteId(suite.id)
    triggerOpenScenarioSuite()
    closeSearch(true)
  }

  // Activates the environment directly via the API + a targeted invalidation, rather than
  // the `useActivateEnvironment(selectedProjectId)` mutation hook — that hook is bound to
  // the *current* render's selectedProjectId, which is still the old project in this same
  // synchronous handler (the `setSelectedProject` call above only takes effect next
  // render), so its invalidation would target the wrong project's query key.
  function handleGlobalEnvironmentSelect(environment: Environment, project: Project) {
    setSelectedProject(project.id)
    const previous = useUIStore.getState().activeEnvironmentId
    setActiveEnvironment(environment.id)
    activateEnvironment(environment.id)
      .catch(() => {
        setActiveEnvironment(previous)
        toast.error('Failed to activate environment')
      })
      .finally(() => {
        void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(project.id) })
      })
    closeSearch(true)
  }

  function handleGlobalActionSelect(actionId: GlobalSearchActionId) {
    if (actionId === 'toggle-theme') toggleTheme()
    else if (actionId === 'open-shortcuts') triggerShortcutsDialog()
    else setIsCreatingProject(true)
    closeSearch(true)
  }

  function handleGlobalProjectSelect(project: Project) {
    setSelectedProject(project.id)
    openTab({ type: 'project', id: project.id, endpointId: '', projectId: project.id, label: project.name })
    closeSearch(true)
  }

  function toggleSearch() {
    if (showSearch) {
      closeSearch()
    } else {
      setShowSearch(true)
      // Focus via ref after render
      requestAnimationFrame(() => searchInputRef.current?.focus())
    }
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
    event: DragOverEvent | DragEndEvent,
  ): { folder: Folder; position: FolderDropPosition } | null {
    const overId = event.over?.id as string | undefined
    const overFolder = overId ? (folders ?? []).find((f) => f.id === overId) : undefined
    if (!overFolder || !event.over) return null

    const activeRect = event.active.rect.current.translated
    if (!activeRect) return { folder: overFolder, position: 'inside' }

    const relativeY = (activeRect.top + activeRect.height / 2 - event.over.rect.top) / event.over.rect.height
    return { folder: overFolder, position: resolveDropPosition(relativeY) }
  }

  function handleDragStart(event: DragStartEvent) {
    setOverInvalid(false)
    setDragOverFolderId(null)
    setDragOverPosition(null)
    const draggedId = event.active.id as string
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

  function handleDragOver(event: DragOverEvent) {
    if (!draggedFolderId) { setOverInvalid(false); return }
    const overId = event.over?.id as string | undefined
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
                toast.success(`Moved "${draggedFolder.name}"`, {
                  action: {
                    label: 'Undo',
                    onClick: () =>
                      updateFolder.mutate({
                        id: draggedId,
                        payload: { parent_id: previousParentId, order: previousOrder },
                      }),
                  },
                })
              },
            }
          : undefined,
      )
      return
    }

    const dragged = (endpoints ?? []).find((e) => e.id === draggedId)
    if (!dragged) return

    const allFolderIds = new Set((folders ?? []).map((f) => f.id))

    let newFolderId: string | null = dragged.folder_id

    if (overId === ROOT_DROP_ID) {
      newFolderId = null
    } else if (allFolderIds.has(overId)) {
      newFolderId = overId
    } else {
      const overEndpoint = (endpoints ?? []).find((e) => e.id === overId)
      if (overEndpoint) {
        newFolderId = overEndpoint.folder_id
      }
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
              toast.success(`Moved "${dragged.name ?? dragged.path}"`, {
                action: {
                  label: 'Undo',
                  onClick: () =>
                    moveEndpoint.mutate({
                      id: draggedId,
                      projectId,
                      folder_id: previousFolderId,
                      order: previousOrder,
                    }),
                },
              })
            },
          }
        : undefined,
    )
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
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
            <button
              className={cn(
                'w-6 h-6 flex items-center justify-center rounded-sm',
                showSearch ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={toggleSearch}
              aria-label={showSearch ? 'Close search' : 'Search endpoints'}
              title={showSearch ? 'Close search' : 'Search endpoints'}
            >
              <Search size={12} />
            </button>
            {canEdit && (
              <button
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

        {/* Search input */}
        {showSearch && (
          <div className="px-2 py-1 border-b border-border/40 flex items-center gap-1">
            <input
              ref={searchInputRef}
              className="flex-1 h-6 text-xs bg-background border border-border rounded-sm px-2 outline-none focus:border-muted-foreground"
              placeholder="Filter endpoints…"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') { e.preventDefault(); closeSearch(); return }
                if (isGlobalSearch && e.key === 'ArrowDown') {
                  e.preventDefault()
                  globalSearchResultsRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
                }
              }}
              aria-label="Filter endpoints"
            />
            {filterQuery && (
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm shrink-0"
                onClick={() => setFilterQuery('')}
                aria-label="Clear filter"
                title="Clear filter"
              >
                <X size={11} />
              </button>
            )}
            <button
              className={cn(
                'w-6 h-6 flex items-center justify-center rounded-sm shrink-0',
                searchScope === 'global' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => setSearchScope(searchScope === 'global' ? 'project' : 'global')}
              aria-pressed={searchScope === 'global'}
              aria-label={searchScope === 'global' ? 'Search this project only' : 'Search all projects'}
              title={searchScope === 'global' ? 'Search this project only' : 'Search all projects'}
            >
              <Boxes size={12} />
            </button>
          </div>
        )}

        {/* Recent global search queries — shown only while global scope is on but nothing
            has been typed yet, so re-running a past search is one click instead of
            re-remembering and re-typing it (2026-08-22 UX audit follow-up). Selecting one
            fills the input, which then falls through to the normal isGlobalSearch path below. */}
        {showSearch && searchScope === 'global' && !isFiltering && recentSearchQueries.length > 0 && (
          <div className="px-2 py-1.5 flex flex-col gap-1 border-b border-border/40">
            <span className="px-0.5 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              Recent searches
            </span>
            <div className="flex flex-col gap-0.5">
              {recentSearchQueries.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="w-full min-h-7 px-1.5 py-1 flex items-center gap-1.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
                  onClick={() => setFilterQuery(q)}
                >
                  <History size={12} className="shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-xs">{q}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Global (cross-project) search results — Phase 6.2 P2-5 — replaces the tree
            entirely while active, rather than hiding it via CSS, so a matching endpoint
            name can never appear twice in the DOM at once. */}
        {isGlobalSearch ? (
          <GlobalSearchResults
            ref={globalSearchResultsRef}
            query={filterQuery}
            theme={theme}
            onSelectEndpoint={handleGlobalEndpointSelect}
            onSelectResource={handleGlobalResourceSelect}
            onSelectWorkflow={handleGlobalWorkflowSelect}
            onSelectEnvironment={handleGlobalEnvironmentSelect}
            onSelectProject={handleGlobalProjectSelect}
            onSelectAction={handleGlobalActionSelect}
            onExitToInput={() => searchInputRef.current?.focus()}
            onClose={closeSearch}
          />
        ) : (
        <div
          ref={treeRef}
          role="tree"
          aria-label="Endpoints and folders"
          onKeyDown={handleTreeKeyDown}
          className="px-1 space-y-0.5 overflow-x-auto"
        >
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
                  className="h-7 px-2 w-full text-xs bg-background border border-border rounded-sm outline-none focus:border-muted-foreground"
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
                    No endpoints match &ldquo;{filterQuery}&rdquo;.{' '}
                    <button
                      className="text-foreground underline underline-offset-2 hover:no-underline"
                      onClick={() => setFilterQuery('')}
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
        )}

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
          <div className="h-7 px-1 flex items-center gap-1 rounded-sm bg-accent text-accent-foreground shadow-lg opacity-90 cursor-grabbing">
            <div className="w-3" />
            <MethodBadge method={activeEndpoint.method} />
            {activeEndpoint.name ? (
              <span className="flex-1 truncate text-xs">{activeEndpoint.name}</span>
            ) : (
              <span className="flex-1 truncate font-mono text-xs text-muted-foreground">{activeEndpoint.path}</span>
            )}
          </div>
        )}
        {draggedFolderId && (() => {
          const draggedFolder = (folders ?? []).find((f) => f.id === draggedFolderId)
          if (!draggedFolder) return null
          return (
            <div className="flex flex-col gap-1">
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
                <span className="text-[10px] text-red-700 dark:text-red-400 bg-background/90 rounded-sm px-1.5 py-0.5 shadow-sm">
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
