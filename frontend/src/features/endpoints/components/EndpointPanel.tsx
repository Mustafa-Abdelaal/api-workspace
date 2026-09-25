import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useUIStore } from '@/lib/store'
import { EndpointRow } from './EndpointRow'
import { EndpointFormModal } from './EndpointFormModal'
import type { Endpoint } from '@/types/endpoint'

interface EndpointPanelProps {
  projectId: string
  canEdit: boolean
}

export function EndpointPanel({ projectId, canEdit }: EndpointPanelProps) {
  const { data: endpoints, isLoading, isError } = useEndpointList(projectId)
  const activeTabId = useUIStore((s) => s.activeTabId)
  const openTab = useUIStore((s) => s.openTab)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const closeEndpointTabs = useUIStore((s) => s.closeEndpointTabs)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEndpoint, setEditingEndpoint] = useState<Endpoint | undefined>(undefined)

  function handleOpen(endpoint: Endpoint) {
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
  }

  function handleEdit(endpoint: Endpoint) {
    setEditingEndpoint(endpoint)
    setIsModalOpen(true)
  }

  function handleAddNew() {
    setEditingEndpoint(undefined)
    setIsModalOpen(true)
  }

  function handleSaved(endpoint: Endpoint) {
    // Opens the saved endpoint in a tab.
    // For creates: this opens a new tab pointing at the created endpoint.
    // For edits: openTab deduplicates (the tab is already open), so it just
    // activates it; the display refreshes automatically via cache invalidation.
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
  }

  function handleDeleted(id: string) {
    // Close the deleted endpoint's tab and any Example tabs opened from it
    closeEndpointTabs(id)
  }

  return (
    <div className="flex flex-col">
      {/* Section header */}
      <div className="h-7 px-2 flex items-center justify-between shrink-0">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          Endpoints
        </span>
        {canEdit && (
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground"
            onClick={handleAddNew}
            aria-label="New endpoint"
            title="New endpoint"
          >
            <Plus size={13} />
          </button>
        )}
      </div>

      {/* List */}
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

        {!isLoading && !isError && endpoints?.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">No endpoints yet.</p>
        )}

        {!isLoading &&
          !isError &&
          endpoints?.map((endpoint) => (
            <EndpointRow
              key={endpoint.id}
              endpoint={endpoint}
              isActive={activeTabId === endpoint.id}
              canEdit={canEdit}
              onOpen={handleOpen}
              onEdit={handleEdit}
              onDeleted={handleDeleted}
            />
          ))}
      </div>

      <EndpointFormModal
        projectId={projectId}
        endpoint={editingEndpoint}
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        onSaved={handleSaved}
      />
    </div>
  )
}
