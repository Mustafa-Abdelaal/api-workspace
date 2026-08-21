import { fuzzyMatch } from '@/lib/fuzzyMatch'
import type { Endpoint } from '@/types/endpoint'

/** Case-insensitive fuzzy (order-preserving subsequence) match against an endpoint's
 * name/path — the single filter rule `FolderTreePanel.tsx`'s per-project search already
 * applies, extracted so the P2-5 cross-project search reuses the exact same rule instead of
 * a second, drifting copy. */
export function matchesEndpointQuery(endpoint: Endpoint, query: string): boolean {
  if (!query.trim()) return true
  return fuzzyMatch(endpoint.name ?? '', query) || fuzzyMatch(endpoint.path, query)
}
