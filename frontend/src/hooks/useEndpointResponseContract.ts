import { useMemo } from 'react'
import { useFieldListForEndpoint } from '@/features/fields/queries/useFieldList'
import { useResourceFieldTree } from '@/hooks/useResourceFieldTree'
import type { FieldsByResourceId } from '@/lib/driftValidator'
import { buildResponseRoot, withBuiltinFieldLists, type ResponseShapeSource } from '@/lib/responseContract'
import type { Field } from '@/types/field'

interface EndpointResponseContract {
  /** The fields at the root of the response body (see `buildResponseRoot`) — undefined while
   *  loading or when no Resource is linked. */
  rootFields: Field[] | undefined
  /** Every fetched Resource's field list plus the built-in paginator lists, keyed by id. */
  fieldsByResourceId: FieldsByResourceId
  /** The endpoint's own extra fields, once loaded. */
  extraFields: Field[] | undefined
}

/**
 * What the endpoint's response should look like (ADR 030 §4): its linked Resource and the Resources
 * nested in it, put under `data` / given a paginator's `links` and `meta` / given the endpoint's
 * extra fields as its shape says. Every reader of the response contract (drift check, checklist,
 * token paths) takes this instead of reading `resource_id` and assuming the root is the Resource.
 */
export function useEndpointResponseContract(
  endpoint: (ResponseShapeSource & { id: string }) | null | undefined,
): EndpointResponseContract {
  const { data: extraFields } = useFieldListForEndpoint(endpoint?.resource_id ? endpoint.id : null)
  const { rootFields: resourceFields, fieldsByResourceId } = useResourceFieldTree(endpoint?.resource_id, extraFields)

  return useMemo(() => {
    const rootFields =
      endpoint && resourceFields && extraFields ? (buildResponseRoot(endpoint, resourceFields, extraFields) ?? undefined) : undefined

    return { rootFields, fieldsByResourceId: withBuiltinFieldLists(fieldsByResourceId), extraFields }
  }, [endpoint, resourceFields, extraFields, fieldsByResourceId])
}
