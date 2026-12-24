import { useMemo } from 'react'
import { useEndpointResponseContract } from '@/hooks/useEndpointResponseContract'
import { flattenJsonPaths, flattenResourceFieldPaths } from '@/lib/jsonPath'
import { rootPathPrefix, type ResponseShapeSource } from '@/lib/responseContract'
import { useExecutionStore } from '@/stores/executionStore'
import { parseJsonExact } from '@/lib/parseJsonExact'

export interface ExtractionPathSuggestion {
  path: string
  /** The value at `path` in the last response, or the contract field's type. */
  hint: string
}

export interface ExtractionPathSuggestions {
  /** Where the suggestions came from — null when neither source has any paths. */
  source: 'response' | 'resource' | null
  items: ExtractionPathSuggestion[]
}

const MAX_SUGGESTIONS = 200

/**
 * JSON path suggestions for a tab's Post-Request Extractions: the leaf paths of the
 * tab's last JSON response when there is one, otherwise the leaf paths of the
 * endpoint's response contract (its Resource under `data` or not, a paginator's `links` and
 * `meta`, extra fields, nested resources included).
 */
export function useExtractionPathSuggestions(
  tabId: string,
  endpoint: (ResponseShapeSource & { id: string }) | null | undefined,
): ExtractionPathSuggestions {
  const resourceId = endpoint?.resource_id
  const responseBody = useExecutionStore((s) => s.tabs[tabId]?.response?.body ?? null)
  const { rootFields, fieldsByResourceId } = useEndpointResponseContract(endpoint)

  return useMemo<ExtractionPathSuggestions>(() => {
    if (responseBody) {
      try {
        const paths = flattenJsonPaths(parseJsonExact(responseBody), MAX_SUGGESTIONS)
        if (paths.length > 0) {
          return { source: 'response', items: paths.map((p) => ({ path: p.path, hint: p.value })) }
        }
      } catch {
        // Not JSON (HTML error page, plain text) — fall through to the contract.
      }
    }

    if (resourceId && rootFields) {
      const paths = flattenResourceFieldPaths(rootFields, fieldsByResourceId, MAX_SUGGESTIONS, endpoint ? rootPathPrefix(endpoint) : '')
      if (paths.length > 0) {
        return { source: 'resource', items: paths.map((p) => ({ path: p.path, hint: p.type })) }
      }
    }

    return { source: null, items: [] }
  }, [responseBody, resourceId, endpoint, rootFields, fieldsByResourceId])
}
