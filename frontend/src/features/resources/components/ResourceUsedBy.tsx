import { useMemo } from 'react'
import { Popover, PopoverTrigger, PopoverContent, PopoverClose } from '@/components/ui/popover'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useDTOList } from '@/features/dtos/queries/useDTOList'
import { useResourceUsages } from '@/features/resources/queries/useResourceList'
import { methodColorClass } from '@/components/journal/journalUtils'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import type { Endpoint } from '@/types/endpoint'
import type { ProjectDTOListItem } from '@/types/dto'
import type { Resource, ResourceUsageNestedField } from '@/types/resource'

interface ResourceUsedByProps {
  /** The endpoint whose Contract view is open — always listed first. */
  endpoint: Endpoint
  resource: Resource
  /** The project's Resources, to find the ones that extend a Resource (single-level inheritance). */
  resources: Resource[]
}

interface Consumer {
  endpoint: Endpoint
  /** How the endpoint reaches this Resource when it doesn't return it directly, e.g. "via AdminResource". */
  via: string | null
}

/** Every endpoint whose contract a change to `resource`'s fields reaches: the endpoints returning it or a
 *  Resource that extends it, and — one level up — those returning a Resource that nests it in a field,
 *  the endpoints with a response key typed as it, and those whose request body nests it. */
function collectConsumers(
  current: Endpoint,
  resource: Resource,
  resources: Resource[],
  endpoints: Endpoint[],
  nested: ResourceUsageNestedField[],
  dtos: ProjectDTOListItem[],
): Consumer[] {
  const byId = new Map<string, Consumer>()
  const endpointById = new Map(endpoints.map((e) => [e.id, e]))
  const add = (e: Endpoint | undefined, via: string | null) => {
    if (e && !byId.has(e.id)) byId.set(e.id, { endpoint: e, via })
  }
  const addReturning = (resourceId: string, via: string | null) => {
    for (const e of endpoints) if (e.resource_id === resourceId) add(e, via)
    for (const child of resources) {
      if (child.parent_id !== resourceId) continue
      for (const e of endpoints) if (e.resource_id === child.id) add(e, via ?? `via ${child.name}`)
    }
  }

  add(current, null)
  addReturning(resource.id, null)
  for (const n of nested) {
    if (n.parent_type === 'resource') {
      addReturning(n.parent_id, `in ${n.parent_name}.${n.field_name}`)
    } else if (n.parent_type === 'endpoint') {
      add(endpointById.get(n.parent_id), `in its ${n.field_name} key`)
    } else {
      const via = `in its request body's ${n.field_name}`
      const dto = dtos.find((d) => d.id === n.parent_id)
      if (dto) add(endpointById.get(dto.endpoint_id), via)
      for (const e of endpoints) if (e.request_schema_id === n.parent_id) add(e, via)
    }
  }

  return [...byId.values()]
}

/**
 * How many endpoints a change to this Resource's fields reaches (2026-10-11 UX audit
 * UX-contract-shared-resource-blast-radius), from the project's endpoint list, the Resource's usages
 * and — only when a request body nests it — the project's request schemas. It claims a count only once
 * all of them have loaded: nothing while they load, "Usage unknown" when one fails. The count opens
 * the list, and each row opens that endpoint.
 */
export function ResourceUsedBy({ endpoint, resource, resources }: ResourceUsedByProps) {
  const endpointList = useEndpointList(endpoint.project_id)
  const usages = useResourceUsages(resource.id, true)
  const needsDtos = !!usages.data?.nested_in_fields.some((n) => n.parent_type === 'dto')
  const dtoList = useDTOList(needsDtos ? endpoint.project_id : '')
  const openTab = useUIStore((s) => s.openTab)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)

  const ready = endpointList.isSuccess && usages.isSuccess && (!needsDtos || dtoList.isSuccess)
  const failed = endpointList.isError || usages.isError || (needsDtos && dtoList.isError)

  const consumers = useMemo<Consumer[]>(
    () =>
      ready
        ? collectConsumers(endpoint, resource, resources, endpointList.data ?? [], usages.data?.nested_in_fields ?? [], dtoList.data ?? [])
        : [],
    [ready, endpoint, resource, resources, endpointList.data, usages.data, dtoList.data],
  )

  if (failed) return <span className="text-xs text-muted-foreground">Usage unknown</span>
  if (!ready) return null
  if (consumers.length <= 1) {
    return <span className="text-xs text-muted-foreground">Used by this endpoint only</span>
  }

  const label = `Used by ${consumers.length} endpoints`

  function open(target: Endpoint) {
    openTab({ type: 'endpoint', id: target.id, endpointId: target.id, projectId: target.project_id })
    recordRecentEndpoint({
      endpointId: target.id,
      projectId: target.project_id,
      method: target.method,
      name: target.name ?? target.path,
      path: target.path,
    })
  }

  return (
    <Popover>
      <PopoverTrigger className="h-6 px-1 -mx-1 rounded-md text-xs text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {label}
      </PopoverTrigger>
      <PopoverContent className="w-96 max-w-[calc(100vw-2rem)] p-3" align="start">
        <div className="flex flex-col gap-2 text-xs">
          <p className="text-muted-foreground leading-relaxed">
            <span className="font-medium text-foreground">{label}.</span> A change to{' '}
            <span className="font-mono text-foreground">{resource.name}</span>&rsquo;s fields changes the contract
            of all of them.
          </p>
          <ul className="flex flex-col max-h-60 overflow-y-auto -mx-1" aria-label={`Endpoints using ${resource.name}`}>
            {consumers.map(({ endpoint: e, via }) => {
              const isCurrent = e.id === endpoint.id
              const content = (
                <>
                  <span className={cn('font-mono font-bold w-12 shrink-0', methodColorClass(e.method))}>{e.method}</span>
                  {/* Imported endpoints often share a name ("Update the specified resource"), so the path tells them apart. */}
                  <span className="min-w-0 flex-1 flex flex-col">
                    <span className="truncate text-foreground">{e.name || e.path}</span>
                    {e.name && <span className="break-all font-mono text-[11px] text-muted-foreground">{e.path}</span>}
                  </span>
                  {via && <span className="shrink-0 truncate max-w-36 text-muted-foreground" title={via}>{via}</span>}
                  {isCurrent && <span className="shrink-0 text-muted-foreground">this one</span>}
                </>
              )

              return (
                <li key={e.id}>
                  {isCurrent ? (
                    <div className="min-h-7 px-1 py-1 flex items-center gap-2">{content}</div>
                  ) : (
                    <PopoverClose
                      className="w-full min-h-7 px-1 py-1 flex items-center gap-2 rounded-md text-left hover:bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => open(e)}
                    >
                      {content}
                    </PopoverClose>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  )
}
