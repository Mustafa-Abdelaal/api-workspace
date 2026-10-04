import { useMemo } from 'react'
import { useEndpointSourceEnvironments } from '@/features/endpoints/queries/useEndpointSourceEnvironments'
import { useEndpointPresence } from '@/hooks/useEndpointPresence'
import {
  compareQueryParams,
  responseShapeDifferences,
  type FieldComparison,
  type QueryParamComparison,
} from '@/lib/sourceFieldDiff'
import type { TaggedEnvironment } from '@/lib/sourcePresence'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'

/** What the Contract view compares across the tagged environments that have an endpoint (ADR 031 §7). */
export interface EndpointFieldComparison {
  reference: TaggedEnvironment
  /** Request fields, against the endpoint's request schema. */
  request: FieldComparison
  /** Extra response fields, against the endpoint's own response fields. */
  response: FieldComparison
  /** The response Resource's own fields, from the environments that return the linked Resource only;
   *  `null` when the linked Resource wasn't imported, so no environment can name it. */
  resource: FieldComparison | null
  queryParams: QueryParamComparison[]
  /** Environments returning the response with another shape, wrapping or Resource than the row. */
  shapeDifferences: { env: TaggedEnvironment; text: string }[]
}

/**
 * The field-level comparison for an endpoint that at least two tagged environments have, else `null`
 * (with one there is nothing to compare across, and the Manual push is not an environment). The
 * reference is the active tagged environment when it has the endpoint, else the most recently synced
 * one that does: the same one the "Contract differs" badge uses.
 */
export function useEndpointFieldComparison(
  endpoint: Pick<Endpoint, 'id' | 'project_id' | 'source' | 'response_shape' | 'response_wrapped'>,
  linkedResource: Pick<Resource, 'source'> | null,
): EndpointFieldComparison | null {
  const presence = useEndpointPresence(endpoint)
  const comparable = presence.presentIn.length >= 2
  const { data } = useEndpointSourceEnvironments(endpoint, comparable)

  return useMemo(() => {
    if (!comparable || !data || !presence.reference) return null

    const tagged = data.flatMap((c) => (c.environment ? [{ ...c, env: c.environment }] : []))
    const reference = tagged.find((c) => c.env.id === presence.reference?.id) ?? tagged[0]
    if (!reference || tagged.length < 2) return null
    // Reference first, then most recently synced first, as the API orders them.
    const ordered = [reference, ...tagged.filter((c) => c !== reference)]

    const resourceKey = linkedResource?.source?.key ?? null
    const returningResource = ordered.filter((c) => resourceKey !== null && c.response_resource_key === resourceKey)
    // When the reference returns another Resource, presence among those returning this one is
    // judged from the first of them; the shape differences already name the other Resource.
    const resourceReference = returningResource[0]?.env ?? reference.env

    return {
      reference: reference.env,
      request: { reference: reference.env, sources: ordered.map((c) => ({ env: c.env, fields: c.request_fields })) },
      response: { reference: reference.env, sources: ordered.map((c) => ({ env: c.env, fields: c.response_fields })) },
      resource:
        returningResource.length > 0
          ? { reference: resourceReference, sources: returningResource.map((c) => ({ env: c.env, fields: c.resource_fields })) }
          : null,
      queryParams: compareQueryParams(reference.env, ordered.map((c) => ({ env: c.env, params: c.query_params }))),
      shapeDifferences: responseShapeDifferences(endpoint, resourceKey, ordered),
    }
  }, [comparable, data, presence.reference, linkedResource, endpoint])
}
