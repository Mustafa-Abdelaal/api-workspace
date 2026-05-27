import { useState } from 'react'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { useDeleteEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { EndpointRowDeleteConfirm } from './EndpointRowDeleteConfirm'
import type { Endpoint } from '@/types/endpoint'

interface EndpointRowProps {
  endpoint: Endpoint
  isActive: boolean
  onOpen: (endpoint: Endpoint) => void
  onEdit: (endpoint: Endpoint) => void
  onDeleted: (id: string) => void
}

export function EndpointRow({ endpoint, isActive, onOpen, onEdit, onDeleted }: EndpointRowProps) {
  const [isPendingDelete, setIsPendingDelete] = useState(false)
  const deleteEndpoint = useDeleteEndpoint(endpoint.project_id)

  function handleDeleteConfirm() {
    deleteEndpoint.mutate(endpoint.id, {
      onSuccess: () => onDeleted(endpoint.id),
      onSettled: () => setIsPendingDelete(false),
    })
  }

  if (isPendingDelete) {
    return (
      <EndpointRowDeleteConfirm
        endpointPath={endpoint.path}
        isPending={deleteEndpoint.isPending}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setIsPendingDelete(false)}
      />
    )
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${endpoint.method} ${endpoint.path}`}
      className={cn(
        'h-7 px-2 flex items-center gap-1.5 rounded-sm cursor-pointer group',
        'hover:bg-accent hover:text-accent-foreground',
        isActive && 'bg-accent text-accent-foreground',
      )}
      onClick={() => onOpen(endpoint)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen(endpoint)}
    >
      <MethodBadge method={endpoint.method} />
      <span className="flex-1 truncate font-mono text-xs">{endpoint.path}</span>
      <span className="shrink-0 hidden group-hover:flex gap-1">
        <button
          className="text-muted-foreground hover:text-foreground text-xs px-1"
          onClick={(e) => {
            e.stopPropagation()
            onEdit(endpoint)
          }}
          aria-label={`Edit ${endpoint.path}`}
        >
          ✎
        </button>
        <button
          className="text-muted-foreground hover:text-red-400 text-xs px-1"
          onClick={(e) => {
            e.stopPropagation()
            setIsPendingDelete(true)
          }}
          aria-label={`Delete ${endpoint.path}`}
        >
          ✕
        </button>
      </span>
    </div>
  )
}
