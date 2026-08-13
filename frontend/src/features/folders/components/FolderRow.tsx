import { useEffect, useState } from 'react'
import { ChevronRight, Folder as FolderIcon, FolderOpen } from 'lucide-react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { cn } from '@/lib/utils'
import { EndpointRow } from '@/features/endpoints/components/EndpointRow'
import { useUpdateFolder, useDeleteFolder, useCreateFolder } from '@/features/folders/queries/useFolderMutations'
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
import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'

interface FolderRowProps {
  folder: Folder
  endpoints: Endpoint[]
  subFolders: Folder[]
  endpointsInSubFolder: (folderId: string) => Endpoint[]
  activeTabId: string | null
  projectId: string
  canEdit: boolean
  onOpenEndpoint: (endpoint: Endpoint) => void
  onEditEndpoint: (endpoint: Endpoint) => void
  onEndpointDeleted: (id: string) => void
  onAddEndpoint: (folderId: string) => void
  forceExpand?: boolean
}

interface SubFolderRowProps {
  folder: Folder
  endpoints: Endpoint[]
  activeTabId: string | null
  projectId: string
  canEdit: boolean
  onOpenEndpoint: (endpoint: Endpoint) => void
  onEditEndpoint: (endpoint: Endpoint) => void
  onEndpointDeleted: (id: string) => void
  forceExpand?: boolean
}

function SubFolderRow({
  folder,
  endpoints,
  activeTabId,
  projectId,
  canEdit,
  onOpenEndpoint,
  onEditEndpoint,
  onEndpointDeleted,
  forceExpand,
}: SubFolderRowProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const expanded = isExpanded || !!forceExpand
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(folder.name)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const updateFolder = useUpdateFolder(projectId)
  const deleteFolder = useDeleteFolder(projectId)

  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: folder.id })
  const sortedEndpoints = [...endpoints].sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at))
  const endpointIds = sortedEndpoints.map((e) => e.id)

  useEffect(() => {
    if (activeTabId && endpoints.some((ep) => ep.id === activeTabId)) {
      setIsExpanded(true) // eslint-disable-line react-hooks/set-state-in-effect -- one-directional: only opens, never closes; no cycle risk
    }
  }, [activeTabId, endpoints])

  function commitRename() {
    const name = editName.trim()
    if (!name || name === folder.name) { setIsEditing(false); return }
    updateFolder.mutate(
      { id: folder.id, payload: { name } },
      { onSettled: () => setIsEditing(false) },
    )
  }

  function confirmDelete() {
    deleteFolder.mutate(folder.id, {
      onSettled: () => setShowDeleteDialog(false),
    })
  }

  function startRename() {
    setEditName(folder.name)
    setIsEditing(true)
  }

  if (isEditing) {
    return (
      <input
        autoFocus
        className="h-7 px-2 w-full text-xs bg-background border border-border rounded-sm outline-none focus:border-muted-foreground"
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
            ref={setDropRef}
            className={cn(
              'h-7 px-2 flex items-center gap-1.5 rounded-sm cursor-pointer hover:bg-accent hover:text-accent-foreground',
              isOver && 'ring-2 ring-inset ring-blue-500',
            )}
            role="button"
            tabIndex={0}
            aria-label={`Toggle folder ${folder.name}`}
            onClick={() => setIsExpanded((v) => !v)}
            onDoubleClick={(e) => { e.stopPropagation(); if (canEdit) startRename() }}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setIsExpanded((v) => !v)}
          >
            <ChevronRight
              size={11}
              className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')}
            />
            {expanded
              ? <FolderOpen size={12} className="shrink-0 text-muted-foreground" />
              : <FolderIcon size={12} className="shrink-0 text-muted-foreground" />}
            <span className="flex-1 truncate text-xs text-muted-foreground">{folder.name}</span>
          </div>
        </ContextMenuTrigger>
        {canEdit && (
          <ContextMenuContent>
            <ContextMenuItem onClick={startRename}>Rename</ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              className="text-red-700 dark:text-red-400 focus:text-red-700 dark:focus:text-red-400"
              onClick={() => setShowDeleteDialog(true)}
            >
              Delete
            </ContextMenuItem>
          </ContextMenuContent>
        )}
      </ContextMenu>

      {expanded && (
        <div className="ml-3 border-l border-border/50 pl-1">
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
              />
            ))}
          </SortableContext>
          {endpoints.length === 0 && (
            <p className="px-2 py-1 text-[10px] text-muted-foreground">No endpoints.</p>
          )}
        </div>
      )}

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder</AlertDialogTitle>
            <AlertDialogDescription>
              Delete folder &ldquo;{folder.name}&rdquo;? Endpoints inside will be moved to the root level.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={confirmDelete}
              disabled={deleteFolder.isPending}
            >
              {deleteFolder.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function FolderRow({
  folder,
  endpoints,
  subFolders,
  endpointsInSubFolder,
  activeTabId,
  projectId,
  canEdit,
  onOpenEndpoint,
  onEditEndpoint,
  onEndpointDeleted,
  forceExpand,
}: FolderRowProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const expanded = isExpanded || !!forceExpand
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(folder.name)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [isCreatingSubFolder, setIsCreatingSubFolder] = useState(false)
  const [newSubFolderName, setNewSubFolderName] = useState('')

  const updateFolder = useUpdateFolder(projectId)
  const deleteFolder = useDeleteFolder(projectId)
  const createFolder = useCreateFolder(projectId)

  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: folder.id })
  const sortedEndpoints = [...endpoints].sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at))
  const endpointIds = sortedEndpoints.map((e) => e.id)

  useEffect(() => {
    if (!activeTabId) return
    const inDirect = endpoints.some((ep) => ep.id === activeTabId)
    const inSub = subFolders.some((sf) =>
      endpointsInSubFolder(sf.id).some((ep) => ep.id === activeTabId),
    )
    if (inDirect || inSub) setIsExpanded(true) // eslint-disable-line react-hooks/set-state-in-effect -- one-directional: only opens, never closes; no cycle risk
  }, [activeTabId, endpoints, subFolders, endpointsInSubFolder])

  function commitRename() {
    const name = editName.trim()
    if (!name || name === folder.name) { setIsEditing(false); return }
    updateFolder.mutate(
      { id: folder.id, payload: { name } },
      { onSettled: () => setIsEditing(false) },
    )
  }

  function confirmDelete() {
    deleteFolder.mutate(folder.id, {
      onSettled: () => setShowDeleteDialog(false),
    })
  }

  function startRename() {
    setEditName(folder.name)
    setIsEditing(true)
  }

  function startNewSubFolder() {
    setIsExpanded(true)
    setIsCreatingSubFolder(true)
  }

  function commitNewSubFolder() {
    const name = newSubFolderName.trim()
    if (!name) { setIsCreatingSubFolder(false); return }
    createFolder.mutate(
      { name, parent_id: folder.id, order: subFolders.length },
      {
        onSuccess: () => {
          setNewSubFolderName('')
          setIsCreatingSubFolder(false)
        },
        onError: () => setIsCreatingSubFolder(false),
      },
    )
  }

  if (isEditing) {
    return (
      <input
        autoFocus
        className="h-7 px-2 w-full text-xs bg-background border border-border rounded-sm outline-none focus:border-muted-foreground"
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
            ref={setDropRef}
            className={cn(
              'h-7 px-2 flex items-center gap-1.5 rounded-sm cursor-pointer hover:bg-accent hover:text-accent-foreground',
              isOver && 'ring-2 ring-inset ring-blue-500',
            )}
            role="button"
            tabIndex={0}
            aria-label={`Toggle folder ${folder.name}`}
            onClick={() => setIsExpanded((v) => !v)}
            onDoubleClick={(e) => { e.stopPropagation(); if (canEdit) startRename() }}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setIsExpanded((v) => !v)}
          >
            <ChevronRight
              size={11}
              className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')}
            />
            {expanded
              ? <FolderOpen size={12} className="shrink-0 text-muted-foreground" />
              : <FolderIcon size={12} className="shrink-0 text-muted-foreground" />}
            <span className="flex-1 truncate text-xs font-medium">{folder.name}</span>
          </div>
        </ContextMenuTrigger>
        {canEdit && (
          <ContextMenuContent>
            <ContextMenuItem onClick={startRename}>Rename</ContextMenuItem>
            <ContextMenuItem onClick={startNewSubFolder}>New Subfolder</ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              className="text-red-700 dark:text-red-400 focus:text-red-700 dark:focus:text-red-400"
              onClick={() => setShowDeleteDialog(true)}
            >
              Delete
            </ContextMenuItem>
          </ContextMenuContent>
        )}
      </ContextMenu>

      {expanded && (
        <div className="ml-3 border-l border-border/50 pl-1">
          {(forceExpand
            ? subFolders.filter((sf) => endpointsInSubFolder(sf.id).length > 0)
            : subFolders
          ).map((sub) => (
            <SubFolderRow
              key={sub.id}
              folder={sub}
              endpoints={endpointsInSubFolder(sub.id)}
              activeTabId={activeTabId}
              projectId={projectId}
              canEdit={canEdit}
              onOpenEndpoint={onOpenEndpoint}
              onEditEndpoint={onEditEndpoint}
              onEndpointDeleted={onEndpointDeleted}
              forceExpand={forceExpand}
            />
          ))}

          {canEdit && isCreatingSubFolder && (
            <input
              autoFocus
              className="h-7 px-2 w-full text-xs bg-background border border-border rounded-sm outline-none focus:border-muted-foreground"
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
              Delete folder &ldquo;{folder.name}&rdquo;? Endpoints inside will be moved to the root level.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={confirmDelete}
              disabled={deleteFolder.isPending}
            >
              {deleteFolder.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
