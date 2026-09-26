import { useState } from 'react'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import type { EndpointAuthType } from '@/types/endpoint'

const AUTH_TYPE_LABELS: Record<EndpointAuthType, string> = {
  inherit: 'Inherited',
  none: 'No Auth',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
  oauth2: 'OAuth 2.0',
}
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { EndpointFormModal } from './EndpointFormModal'
import type { WorkspaceTab } from '@/lib/store'

interface EndpointDetailViewProps {
  tab: WorkspaceTab
}

export function EndpointDetailView({ tab }: EndpointDetailViewProps) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)
  const [isEditOpen, setIsEditOpen] = useState(false)

  if (!endpoint) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <span className="text-xs text-muted-foreground">Loading endpoint…</span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Name + edit */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          {endpoint.name && (
            <span className="text-sm font-medium text-foreground truncate">{endpoint.name}</span>
          )}
          <div className="flex items-center gap-2">
            <MethodBadge method={endpoint.method} className="text-sm w-16" />
            <span className="font-mono text-sm text-foreground">{endpoint.path}</span>
            {endpoint.auth_type !== 'none' && (
              <span className="text-xs text-yellow-700 dark:text-yellow-400 font-mono border border-yellow-400/30 rounded px-1.5 py-0.5">
                auth
              </span>
            )}
          </div>
        </div>
        <button
          className="shrink-0 h-7 px-2 text-xs text-muted-foreground hover:text-foreground border border-border rounded hover:border-muted-foreground transition-colors"
          onClick={() => setIsEditOpen(true)}
          aria-label="Edit endpoint"
          title="Edit endpoint"
        >
          Edit
        </button>
      </div>

      {/* Description */}
      {endpoint.description && (
        <p className="text-xs text-muted-foreground leading-relaxed">{endpoint.description}</p>
      )}

      {/* Meta grid */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Endpoint ID</span>
          <span className={cn('font-medium text-foreground truncate')}>{endpoint.id}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Project ID</span>
          <span className="font-medium text-foreground truncate">{endpoint.project_id}</span>
        </div>
        {endpoint.resource_id && (
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Resource ID</span>
            <span className="font-medium text-foreground truncate">{endpoint.resource_id}</span>
          </div>
        )}
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Auth Type</span>
          <span className={cn('text-xs font-medium', endpoint.auth_type !== 'none' ? 'text-yellow-700 dark:text-yellow-400' : 'text-foreground')}>
            {AUTH_TYPE_LABELS[endpoint.auth_type] ?? endpoint.auth_type}
          </span>
        </div>
      </div>

      <EndpointFormModal
        projectId={tab.projectId}
        endpoint={endpoint}
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        onSaved={() => setIsEditOpen(false)}
      />
    </div>
  )
}
