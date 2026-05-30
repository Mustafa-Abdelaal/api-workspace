import { useEffect, useRef, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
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
  const rowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [isActive])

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
      ref={rowRef}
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
      {endpoint.name ? (
        <span className="flex-1 truncate text-xs">{endpoint.name}</span>
      ) : (
        <span className="flex-1 truncate font-mono text-xs text-muted-foreground">{endpoint.path}</span>
      )}
      <span className="shrink-0 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
          onClick={(e) => {
            e.stopPropagation()
            onEdit(endpoint)
          }}
          aria-label={`Edit ${endpoint.name ?? endpoint.path}`}
          title="Edit"
        >
          <Pencil size={11} />
        </button>
        <button
          className="text-muted-foreground hover:text-red-400 p-0.5 rounded-sm"
          onClick={(e) => {
            e.stopPropagation()
            setIsPendingDelete(true)
          }}
          aria-label={`Delete ${endpoint.name ?? endpoint.path}`}
          title="Delete"
        >
          <Trash2 size={11} />
        </button>
      </span>
    </div>
  )
}
