import { DTOManager } from './DTOManager'
import { ResourceContractTree } from '@/features/resources/components/ResourceContractTree'
import { ResourceLinker } from '@/features/resources/components/ResourceLinker'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import type { Endpoint } from '@/types/endpoint'

interface ContractViewProps {
  endpoint: Endpoint
}

export function ContractView({ endpoint }: ContractViewProps) {
  const { data: resources = [] } = useResourceList(endpoint.project_id)
  const linkedResource = endpoint.resource_id
    ? (resources.find((r) => r.id === endpoint.resource_id) ?? null)
    : null

  return (
    <div className="flex flex-col gap-0 divide-y divide-border">
      <DTOManager endpointId={endpoint.id} />

      <div className="p-4 flex flex-col gap-2">
        <ResourceLinker endpoint={endpoint} resources={resources} />
        {linkedResource && (
          <ResourceContractTree resourceId={linkedResource.id} allResources={resources} />
        )}
      </div>
    </div>
  )
}
