import { useQueries } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { FIELD_STALE_TIME_MS } from '@/lib/constants'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { dtoQueryKey } from '@/features/dtos/queries/useDTOQuery'
import { getDTOForEndpoint } from '@/features/dtos/api'
import {
  fieldListForDTOQueryKey,
  fieldListForEndpointQueryKey,
  fieldListForResourceQueryKey,
} from '@/features/fields/queries/useFieldList'
import { listFieldsForDTO, listFieldsForEndpoint, listFieldsForResource } from '@/features/fields/api'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { listExamples } from '@/features/examples/api'
import { computeContractHealthRows, type ContractHealthRow } from '@/lib/contractHealth'
import type { RequestDTO } from '@/types/dto'
import type { Field } from '@/types/field'
import type { EndpointExample } from '@/types/example'

interface UseContractHealthResult {
  rows: ContractHealthRow[]
  isLoading: boolean
  isError: boolean
}

/**
 * Composes the same per-endpoint DTO/Resource/Example queries `EndpointSummaryCard`
 * and `ExampleManager` already warm one endpoint at a time, across every endpoint in
 * a project at once — for the Contract Health view. Reuses their exact query keys
 * (`dtoQueryKey`, `fieldListForDTOQueryKey`, `fieldListForResourceQueryKey`,
 * `fieldListForEndpointQueryKey`, `exampleListQueryKey`) so an already-open endpoint tab's cache is shared rather
 * than refetched.
 */
export function useContractHealth(projectId: string): UseContractHealthResult {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()
  const authReady = hasHydrated && !!token

  const {
    data: endpoints = [],
    isLoading: endpointsLoading,
    isError: endpointsError,
  } = useEndpointList(projectId)
  const { data: resources = [] } = useResourceList(projectId)

  const dtoQueries = useQueries({
    queries: endpoints.map((endpoint) => ({
      queryKey: dtoQueryKey(endpoint.id),
      queryFn: () => getDTOForEndpoint(endpoint.id),
      enabled: authReady,
      staleTime: 30_000,
    })),
  })

  const dtoByEndpointId: Record<string, RequestDTO | null | undefined> = {}
  endpoints.forEach((endpoint, i) => {
    dtoByEndpointId[endpoint.id] = dtoQueries[i]?.data
  })

  const dtoIds = Array.from(
    new Set(
      Object.values(dtoByEndpointId)
        .filter((dto): dto is RequestDTO => !!dto)
        .map((dto) => dto.id),
    ),
  )

  const dtoFieldsQueries = useQueries({
    queries: dtoIds.map((dtoId) => ({
      queryKey: fieldListForDTOQueryKey(dtoId),
      queryFn: () => listFieldsForDTO(dtoId),
      enabled: authReady,
      staleTime: FIELD_STALE_TIME_MS,
    })),
  })
  const dtoFieldsByDtoId: Record<string, Field[] | undefined> = {}
  dtoIds.forEach((id, i) => {
    dtoFieldsByDtoId[id] = dtoFieldsQueries[i]?.data
  })

  const resourceIds = Array.from(
    new Set(endpoints.map((e) => e.resource_id).filter((id): id is string => !!id)),
  )

  const resourceFieldsQueries = useQueries({
    queries: resourceIds.map((resourceId) => ({
      queryKey: fieldListForResourceQueryKey(resourceId),
      queryFn: () => listFieldsForResource(resourceId),
      enabled: authReady,
      staleTime: FIELD_STALE_TIME_MS,
    })),
  })
  const resourceFieldsByResourceId: Record<string, Field[] | undefined> = {}
  resourceIds.forEach((id, i) => {
    resourceFieldsByResourceId[id] = resourceFieldsQueries[i]?.data
  })

  // The keys each endpoint returns beside its Resource (ADR 030 §2) — only an endpoint with a
  // linked Resource can have any.
  const endpointsWithResource = endpoints.filter((e) => !!e.resource_id)
  const extraFieldsQueries = useQueries({
    queries: endpointsWithResource.map((endpoint) => ({
      queryKey: fieldListForEndpointQueryKey(endpoint.id),
      queryFn: () => listFieldsForEndpoint(endpoint.id),
      enabled: authReady,
      staleTime: FIELD_STALE_TIME_MS,
    })),
  })
  const extraFieldsByEndpointId: Record<string, Field[] | undefined> = {}
  endpointsWithResource.forEach((endpoint, i) => {
    extraFieldsByEndpointId[endpoint.id] = extraFieldsQueries[i]?.data
  })

  const exampleQueries = useQueries({
    queries: endpoints.map((endpoint) => ({
      queryKey: exampleListQueryKey(endpoint.id),
      queryFn: () => listExamples(endpoint.id),
      enabled: authReady,
    })),
  })
  const examplesByEndpointId: Record<string, EndpointExample[] | undefined> = {}
  endpoints.forEach((endpoint, i) => {
    examplesByEndpointId[endpoint.id] = exampleQueries[i]?.data
  })

  const rows = computeContractHealthRows(
    endpoints,
    resources,
    dtoByEndpointId,
    dtoFieldsByDtoId,
    resourceFieldsByResourceId,
    examplesByEndpointId,
    extraFieldsByEndpointId,
  )

  const isLoading =
    endpointsLoading || dtoQueries.some((q) => q.isLoading) || exampleQueries.some((q) => q.isLoading)

  return { rows, isLoading, isError: endpointsError }
}
