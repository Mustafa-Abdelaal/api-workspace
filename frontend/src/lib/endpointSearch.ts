import { fuzzyMatch } from '@/lib/fuzzyMatch'

/** Case-insensitive fuzzy (order-preserving subsequence) match against an endpoint's
 * name/path — the single filter rule `FolderTreePanel.tsx`'s per-project search already
 * applies, extracted so the P2-5 cross-project search reuses the exact same rule instead of
 * a second, drifting copy. Typed against a minimal `{ name, path }` shape rather than the full
 * `Endpoint` model so `PostmanImportTree.tsx`'s `ImportPlanEndpoint` (same two fields, different
 * shape everywhere else — a planned-but-not-yet-created endpoint) can reuse this same rule too. */
export function matchesEndpointQuery(endpoint: { name: string | null; path: string }, query: string): boolean {
  if (!query.trim()) return true
  return fuzzyMatch(endpoint.name ?? '', query) || fuzzyMatch(endpoint.path, query)
}
