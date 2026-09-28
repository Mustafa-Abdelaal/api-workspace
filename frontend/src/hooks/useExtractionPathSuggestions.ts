import { useMemo } from 'react'
import { useResourceFieldTree } from '@/hooks/useResourceFieldTree'
import { flattenJsonPaths, flattenResourceFieldPaths } from '@/lib/jsonPath'
import { useExecutionStore } from '@/stores/executionStore'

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
 * endpoint's linked Resource contract (nested resources included).
 */
export function useExtractionPathSuggestions(
  tabId: string,
  resourceId: string | null | undefined,
): ExtractionPathSuggestions {
  const responseBody = useExecutionStore((s) => s.tabs[tabId]?.response?.body ?? null)
  const { rootFields, fieldsByResourceId } = useResourceFieldTree(resourceId)

  return useMemo<ExtractionPathSuggestions>(() => {
    if (responseBody) {
      try {
        const paths = flattenJsonPaths(JSON.parse(responseBody), MAX_SUGGESTIONS)
        if (paths.length > 0) {
          return { source: 'response', items: paths.map((p) => ({ path: p.path, hint: p.value })) }
        }
      } catch {
        // Not JSON (HTML error page, plain text) — fall through to the contract.
      }
    }

    if (resourceId && rootFields) {
      const paths = flattenResourceFieldPaths(rootFields, fieldsByResourceId, MAX_SUGGESTIONS)
      if (paths.length > 0) {
        return { source: 'resource', items: paths.map((p) => ({ path: p.path, hint: p.type })) }
      }
    }

    return { source: null, items: [] }
  }, [responseBody, resourceId, rootFields, fieldsByResourceId])
}
