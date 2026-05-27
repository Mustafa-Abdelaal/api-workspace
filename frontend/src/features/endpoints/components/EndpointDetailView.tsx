import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import type { WorkspaceTab } from '@/lib/store'

interface EndpointDetailViewProps {
  tab: WorkspaceTab
}

export function EndpointDetailView({ tab }: EndpointDetailViewProps) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)

  if (!endpoint) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <span className="text-xs text-muted-foreground">Loading endpoint…</span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Path + method */}
      <div className="flex items-center gap-3">
        <MethodBadge method={endpoint.method} className="text-sm w-16" />
        <span className="font-mono text-sm text-foreground">{endpoint.path}</span>
        {endpoint.auth_required && (
          <span className="text-xs text-yellow-400 font-mono border border-yellow-400/30 rounded px-1.5 py-0.5">
            auth
          </span>
        )}
      </div>

      {/* Description */}
      {endpoint.description && (
        <p className="text-xs text-muted-foreground leading-relaxed">{endpoint.description}</p>
      )}

      {/* Meta grid */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Endpoint ID</span>
          <span className={cn('font-mono text-foreground/80 truncate')}>{endpoint.id}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Project ID</span>
          <span className="font-mono text-foreground/80 truncate">{endpoint.project_id}</span>
        </div>
        {endpoint.resource_id && (
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Resource ID</span>
            <span className="font-mono text-foreground/80 truncate">{endpoint.resource_id}</span>
          </div>
        )}
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground uppercase tracking-wide text-[10px]">Auth Required</span>
          <span className={cn('font-mono', endpoint.auth_required ? 'text-yellow-400' : 'text-muted-foreground')}>
            {endpoint.auth_required ? 'yes' : 'no'}
          </span>
        </div>
      </div>
    </div>
  )
}
