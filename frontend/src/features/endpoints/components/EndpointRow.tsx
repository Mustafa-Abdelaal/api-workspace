import { useEffect, useRef, useState } from 'react'
import { Copy, GripVertical, Pencil, Trash2 } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { useDeleteEndpoint, useDuplicateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { EndpointRowDeleteConfirm } from './EndpointRowDeleteConfirm'
import type { Endpoint } from '@/types/endpoint'

interface EndpointRowProps {
  endpoint: Endpoint
  isActive: boolean
  canEdit: boolean
  onOpen: (endpoint: Endpoint) => void
  onEdit: (endpoint: Endpoint) => void
  onDeleted: (id: string) => void
}

export function EndpointRow({ endpoint, isActive, canEdit, onOpen, onEdit, onDeleted }: EndpointRowProps) {
  const [isPendingDelete, setIsPendingDelete] = useState(false)
  const deleteEndpoint = useDeleteEndpoint(endpoint.project_id)
  const duplicateEndpoint = useDuplicateEndpoint(endpoint.project_id)
  const rowRef = useRef<HTMLDivElement>(null)

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: endpoint.id,
  })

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
        endpointName={endpoint.name ?? endpoint.path}
        isPending={deleteEndpoint.isPending}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setIsPendingDelete(false)}
      />
    )
  }

  return (
    <div
      ref={(node) => {
        setNodeRef(node)
        rowRef.current = node
      }}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      role="button"
      tabIndex={0}
      aria-label={`Open ${endpoint.method} ${endpoint.path}`}
      className={cn(
        'h-7 px-1 flex items-center gap-1 rounded-sm cursor-pointer group',
        'hover:bg-accent hover:text-accent-foreground',
        isActive && 'bg-accent text-accent-foreground',
        isDragging && 'opacity-50',
      )}
      onClick={() => onOpen(endpoint)}
      onKeyDown={(e) => {
        // `Space` also scrolls the sidebar by default on a non-native `role="button"` div
        // unless prevented (2026-08-17 audit "Space on a row does not preventDefault").
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(endpoint)
        }
      }}
    >
      {canEdit && (
        <span
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 cursor-grab active:cursor-grabbing"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Drag ${endpoint.name ?? endpoint.path}`}
        >
          <GripVertical size={11} />
        </span>
      )}
      <MethodBadge method={endpoint.method} />
      {endpoint.name ? (
        <span className="flex-1 min-w-10 truncate text-xs" title={endpoint.name}>{endpoint.name}</span>
      ) : (
        <span className="flex-1 min-w-10 truncate font-mono text-xs text-muted-foreground" title={endpoint.path}>{endpoint.path}</span>
      )}
      {canEdit && (
        <span className="shrink-0 flex gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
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
            className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
            onClick={(e) => {
              e.stopPropagation()
              duplicateEndpoint.mutate(endpoint.id)
            }}
            aria-label={`Duplicate ${endpoint.name ?? endpoint.path}`}
            title="Duplicate"
            disabled={duplicateEndpoint.isPending}
          >
            <Copy size={11} />
          </button>
          <button
            className="text-muted-foreground hover:text-red-700 dark:hover:text-red-400 p-0.5 rounded-sm"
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
      )}
    </div>
  )
}
