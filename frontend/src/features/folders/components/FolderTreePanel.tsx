import { useCallback, useState } from 'react'
import { Globe, FolderPlus, Plus } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useCreateFolder } from '@/features/folders/queries/useFolderMutations'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useUIStore } from '@/lib/store'
import { FolderRow } from './FolderRow'
import { EndpointRow } from '@/features/endpoints/components/EndpointRow'
import { EndpointFormModal } from '@/features/endpoints/components/EndpointFormModal'
import type { Endpoint } from '@/types/endpoint'

interface FolderTreePanelProps {
  projectId: string
}

export function FolderTreePanel({ projectId }: FolderTreePanelProps) {
  const { data: folders, isLoading: foldersLoading, isError: foldersError } = useFolderList(projectId)
  const { data: endpoints, isLoading: endpointsLoading, isError: endpointsError } = useEndpointList(projectId)
  const isError = foldersError || endpointsError

  const activeTabId = useUIStore((s) => s.activeTabId)
  const openTab = useUIStore((s) => s.openTab)
  const closeTab = useUIStore((s) => s.closeTab)
  const initDraft = useUIStore((s) => s.initDraft)

  const { data: defaultHeaders } = useProjectDefaultHeaders(projectId)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEndpoint, setEditingEndpoint] = useState<Endpoint | undefined>(undefined)
  const [modalDefaultFolderId, setModalDefaultFolderId] = useState<string | null>(null)
  const [isCreatingRootFolder, setIsCreatingRootFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')

  const createFolder = useCreateFolder(projectId)

  const isLoading = foldersLoading || endpointsLoading

  const rootFolders = [...(folders ?? [])]
    .filter((f) => f.parent_id === null)
    .sort((a, b) => a.order - b.order)

  const subFoldersOf = (parentId: string) =>
    [...(folders ?? [])].filter((f) => f.parent_id === parentId).sort((a, b) => a.order - b.order)

  const endpointsInFolder = useCallback(
    (folderId: string) => (endpoints ?? []).filter((e) => e.folder_id === folderId),
    [endpoints],
  )

  const ungroupedEndpoints = (endpoints ?? []).filter((e) => e.folder_id === null)

  function handleOpenEndpoint(endpoint: Endpoint) {
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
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

  function commitNewRootFolder() {
    const name = newFolderName.trim()
    if (!name) { setIsCreatingRootFolder(false); return }
    createFolder.mutate(
      { name, parent_id: null, order: rootFolders.length },
      {
        onSuccess: () => {
          setNewFolderName('')
          setIsCreatingRootFolder(false)
        },
        onError: () => setIsCreatingRootFolder(false),
      },
    )
  }

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="h-7 px-2 flex items-center justify-between shrink-0">
        <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          <Globe size={11} />
          Endpoints
        </span>
        <span className="flex gap-0.5">
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={() => { setIsCreatingRootFolder(true) }}
            aria-label="New folder"
            title="New folder"
            disabled={isCreatingRootFolder}
          >
            <FolderPlus size={12} />
          </button>
          <button
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={() => handleAddEndpoint(null)}
            aria-label="New endpoint"
            title="New endpoint"
          >
            <Plus size={13} />
          </button>
        </span>
      </div>

      {/* Tree */}
      <div className="px-1 space-y-0.5">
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
            {/* Root folders */}
            {rootFolders.map((folder) => (
              <FolderRow
                key={folder.id}
                folder={folder}
                endpoints={endpointsInFolder(folder.id)}
                subFolders={subFoldersOf(folder.id)}
                endpointsInSubFolder={endpointsInFolder}
                activeTabId={activeTabId}
                projectId={projectId}
                onOpenEndpoint={handleOpenEndpoint}
                onEditEndpoint={handleEditEndpoint}
                onEndpointDeleted={handleEndpointDeleted}
                onAddEndpoint={handleAddEndpoint}
              />
            ))}

            {/* Inline new root folder */}
            {isCreatingRootFolder && (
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
            {ungroupedEndpoints.map((endpoint) => (
              <EndpointRow
                key={endpoint.id}
                endpoint={endpoint}
                isActive={activeTabId === endpoint.id}
                onOpen={handleOpenEndpoint}
                onEdit={handleEditEndpoint}
                onDeleted={handleEndpointDeleted}
              />
            ))}

            {rootFolders.length === 0 && ungroupedEndpoints.length === 0 && !isCreatingRootFolder && (
              <p className="px-2 py-1 text-xs text-muted-foreground">No endpoints yet.</p>
            )}
          </>
        )}
      </div>

      <EndpointFormModal
        projectId={projectId}
        endpoint={editingEndpoint}
        defaultFolderId={modalDefaultFolderId}
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        onSaved={handleModalSaved}
      />
    </div>
  )
}
