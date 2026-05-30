import { Layers } from 'lucide-react'
import { DTOManager } from './DTOManager'
import { ResourceContractTree } from '@/features/resources/components/ResourceContractTree'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import type { Endpoint } from '@/types/endpoint'

interface ContractViewProps {
  endpoint: Endpoint
}

export function ContractView({ endpoint }: ContractViewProps) {
  const { data: resources = [] } = useResourceList(endpoint.project_id)
  const linkedResource = endpoint.resource_id
    ? resources.find((r) => r.id === endpoint.resource_id)
    : null

  return (
    <div className="flex flex-col gap-0 divide-y divide-border">
      {/* Request Schema (DTO) */}
      <DTOManager endpointId={endpoint.id} />

      {/* Response Resource — inheritance tree */}
      {linkedResource ? (
        <div className="p-4 flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <Layers size={12} className="text-muted-foreground" />
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              Response Resource
            </span>
          </div>
          <ResourceContractTree
            resourceId={linkedResource.id}
            allResources={resources}
          />
        </div>
      ) : (
        <div className="p-4">
          <div className="flex items-center gap-1.5 mb-1">
            <Layers size={12} className="text-muted-foreground" />
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              Response Resource
            </span>
          </div>
          <p className="text-xs text-muted-foreground/60">
            No resource linked to this endpoint. Edit the endpoint to link a resource.
          </p>
        </div>
      )}
    </div>
  )
}
