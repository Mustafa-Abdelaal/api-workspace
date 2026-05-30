import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Plus, FolderPlus, Pencil, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EndpointRow } from '@/features/endpoints/components/EndpointRow'
import { useUpdateFolder, useDeleteFolder, useCreateFolder } from '@/features/folders/queries/useFolderMutations'
import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'

interface FolderRowProps {
  folder: Folder
  endpoints: Endpoint[]
  subFolders: Folder[]
  endpointsInSubFolder: (folderId: string) => Endpoint[]
  activeTabId: string | null
  projectId: string
  onOpenEndpoint: (endpoint: Endpoint) => void
  onEditEndpoint: (endpoint: Endpoint) => void
  onEndpointDeleted: (id: string) => void
  onAddEndpoint: (folderId: string) => void
}

interface SubFolderRowProps {
  folder: Folder
  endpoints: Endpoint[]
  activeTabId: string | null
  projectId: string
  onOpenEndpoint: (endpoint: Endpoint) => void
  onEditEndpoint: (endpoint: Endpoint) => void
  onEndpointDeleted: (id: string) => void
  onAddEndpoint: (folderId: string) => void
}

function SubFolderRow({
  folder,
  endpoints,
  activeTabId,
  projectId,
  onOpenEndpoint,
  onEditEndpoint,
  onEndpointDeleted,
  onAddEndpoint,
}: SubFolderRowProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(folder.name)
  const [isPendingDelete, setIsPendingDelete] = useState(false)
  const updateFolder = useUpdateFolder(projectId)

  useEffect(() => {
    if (activeTabId && endpoints.some((ep) => ep.id === activeTabId)) {
      setIsExpanded(true) // eslint-disable-line react-hooks/set-state-in-effect -- one-directional: only opens, never closes; activeTabId never changes as a result of setIsExpanded, so no cycle
    }
  }, [activeTabId, endpoints])
  const deleteFolder = useDeleteFolder(projectId)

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
      onSettled: () => setIsPendingDelete(false),
    })
  }

  if (isPendingDelete) {
    return (
      <div className="h-7 px-2 flex items-center gap-1.5 rounded-sm text-xs bg-accent/50">
        <span className="flex-1 truncate text-muted-foreground">Delete "{folder.name}"?</span>
        <button
          className="text-red-400 hover:text-red-300 px-1"
          onClick={confirmDelete}
          disabled={deleteFolder.isPending}
          aria-label="Confirm delete"
        >
          {deleteFolder.isPending ? '…' : 'Yes'}
        </button>
        <button
          className="text-muted-foreground hover:text-foreground px-1"
          onClick={() => setIsPendingDelete(false)}
          aria-label="Cancel delete"
        >
          No
        </button>
      </div>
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
    <div>
      <div
        className="h-7 px-2 flex items-center gap-1.5 rounded-sm cursor-pointer group hover:bg-accent hover:text-accent-foreground"
        role="button"
        tabIndex={0}
        aria-label={`Toggle folder ${folder.name}`}
        onClick={() => setIsExpanded((v) => !v)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setIsExpanded((v) => !v)}
      >
        <span className={cn('shrink-0 text-muted-foreground w-3 flex items-center', !isExpanded && 'opacity-0 group-hover:opacity-100')}>
          {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </span>
        <span className="flex-1 truncate text-xs text-muted-foreground">{folder.name}</span>

        <span className="shrink-0 hidden group-hover:flex gap-0.5">
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); onAddEndpoint(folder.id) }}
            aria-label={`Add endpoint to ${folder.name}`}
            title="Add endpoint"
          >
            <Plus size={11} />
          </button>
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); setEditName(folder.name); setIsEditing(true) }}
            aria-label={`Rename ${folder.name}`}
          >
            <Pencil size={11} />
          </button>
          <button
            className="text-muted-foreground hover:text-red-400 p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); setIsPendingDelete(true) }}
            aria-label={`Delete ${folder.name}`}
          >
            <Trash2 size={11} />
          </button>
        </span>
      </div>

      {isExpanded && (
        <div className="ml-3 border-l border-border/50 pl-1">
          {endpoints.map((ep) => (
            <EndpointRow
              key={ep.id}
              endpoint={ep}
              isActive={activeTabId === ep.id}
              onOpen={onOpenEndpoint}
              onEdit={onEditEndpoint}
              onDeleted={onEndpointDeleted}
            />
          ))}
          {endpoints.length === 0 && (
            <p className="px-2 py-1 text-[10px] text-muted-foreground">No endpoints.</p>
          )}
        </div>
      )}
    </div>
  )
}

export function FolderRow({
  folder,
  endpoints,
  subFolders,
  endpointsInSubFolder,
  activeTabId,
  projectId,
  onOpenEndpoint,
  onEditEndpoint,
  onEndpointDeleted,
  onAddEndpoint,
}: FolderRowProps) {
  const [isExpanded, setIsExpanded] = useState(false)

  useEffect(() => {
    if (!activeTabId) return
    const inDirect = endpoints.some((ep) => ep.id === activeTabId)
    const inSub = subFolders.some((sf) =>
      endpointsInSubFolder(sf.id).some((ep) => ep.id === activeTabId),
    )
    if (inDirect || inSub) setIsExpanded(true) // eslint-disable-line react-hooks/set-state-in-effect -- one-directional: only opens, never closes; activeTabId never changes as a result of setIsExpanded, so no cycle
  }, [activeTabId, endpoints, subFolders, endpointsInSubFolder])
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(folder.name)
  const [isPendingDelete, setIsPendingDelete] = useState(false)
  const [isCreatingSubFolder, setIsCreatingSubFolder] = useState(false)
  const [newSubFolderName, setNewSubFolderName] = useState('')

  const updateFolder = useUpdateFolder(projectId)
  const deleteFolder = useDeleteFolder(projectId)
  const createFolder = useCreateFolder(projectId)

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
      onSettled: () => setIsPendingDelete(false),
    })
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
          setIsExpanded(true)
        },
        onError: () => setIsCreatingSubFolder(false),
      },
    )
  }

  if (isPendingDelete) {
    return (
      <div className="h-7 px-2 flex items-center gap-1.5 rounded-sm text-xs bg-accent/50">
        <span className="flex-1 truncate text-muted-foreground">Delete "{folder.name}"?</span>
        <button
          className="text-red-400 hover:text-red-300 px-1"
          onClick={confirmDelete}
          disabled={deleteFolder.isPending}
          aria-label="Confirm delete"
        >
          {deleteFolder.isPending ? '…' : 'Yes'}
        </button>
        <button
          className="text-muted-foreground hover:text-foreground px-1"
          onClick={() => setIsPendingDelete(false)}
          aria-label="Cancel delete"
        >
          No
        </button>
      </div>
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
    <div>
      <div
        className="h-7 px-2 flex items-center gap-1.5 rounded-sm cursor-pointer group hover:bg-accent hover:text-accent-foreground"
        role="button"
        tabIndex={0}
        aria-label={`Toggle folder ${folder.name}`}
        onClick={() => setIsExpanded((v) => !v)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setIsExpanded((v) => !v)}
      >
        <span className={cn('shrink-0 text-muted-foreground w-3 flex items-center', !isExpanded && 'opacity-0 group-hover:opacity-100')}>
          {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </span>
        <span className="flex-1 truncate text-xs font-medium">{folder.name}</span>
        <span className="shrink-0 hidden group-hover:flex gap-0.5">
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); onAddEndpoint(folder.id) }}
            aria-label={`Add endpoint to ${folder.name}`}
            title="Add endpoint"
          >
            <Plus size={11} />
          </button>
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={(e) => {
              e.stopPropagation()
              setIsCreatingSubFolder(true)
              setIsExpanded(true)
            }}
            aria-label={`Add subfolder to ${folder.name}`}
            title="Add subfolder"
          >
            <FolderPlus size={11} />
          </button>
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); setEditName(folder.name); setIsEditing(true) }}
            aria-label={`Rename ${folder.name}`}
          >
            <Pencil size={11} />
          </button>
          <button
            className="text-muted-foreground hover:text-red-400 p-0.5 rounded-sm"
            onClick={(e) => { e.stopPropagation(); setIsPendingDelete(true) }}
            aria-label={`Delete ${folder.name}`}
          >
            <Trash2 size={11} />
          </button>
        </span>
      </div>

      {isExpanded && (
        <div className="ml-3 border-l border-border/50 pl-1">
          {subFolders.map((sub) => (
            <SubFolderRow
              key={sub.id}
              folder={sub}
              endpoints={endpointsInSubFolder(sub.id)}
              activeTabId={activeTabId}
              projectId={projectId}
              onOpenEndpoint={onOpenEndpoint}
              onEditEndpoint={onEditEndpoint}
              onEndpointDeleted={onEndpointDeleted}
              onAddEndpoint={onAddEndpoint}
            />
          ))}

          {isCreatingSubFolder && (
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

          {endpoints.map((ep) => (
            <EndpointRow
              key={ep.id}
              endpoint={ep}
              isActive={activeTabId === ep.id}
              onOpen={onOpenEndpoint}
              onEdit={onEditEndpoint}
              onDeleted={onEndpointDeleted}
            />
          ))}
        </div>
      )}
    </div>
  )
}
