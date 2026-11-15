import { fuzzyMatch, fuzzyScore, fuzzyWordsScore } from '@/lib/fuzzyMatch'

/** A query of several words scored against the method, name and path together, in any word
 * order ("stats orders", "POST invoices"). `null` for a single word (the other scores already
 * cover it) and when a word matches nothing. */
export function endpointWordsScore(
  endpoint: { method: string; name: string | null; path: string },
  query: string,
): number | null {
  if (query.trim().split(/\s+/).length < 2) return null
  return fuzzyWordsScore(`${endpoint.method} ${endpoint.name ?? ''} ${endpoint.path}`, query)
}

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

/** How well `endpoint` matches `query`, the same ranking Search everywhere uses: the best
 * `fuzzyScore` over the endpoint name (when it has one), its path, and `"<METHOD> <path>"` —
 * so typing a method still narrows the list the way the old picker did. `null` when nothing
 * matches; `0` for an empty query (every endpoint scores 0, so a stable sort keeps the
 * list's current order). */
export function endpointQueryScore(
  endpoint: { method: string; name: string | null; path: string },
  query: string,
): number | null {
  const q = query.trim()
  if (!q) return 0
  const scores = [
    endpoint.name ? fuzzyScore(endpoint.name, query) : null,
    fuzzyScore(endpoint.path, query),
    fuzzyScore(`${endpoint.method} ${endpoint.path}`, query),
    endpointWordsScore(endpoint, query),
  ].filter((score): score is number => score !== null)
  return scores.length > 0 ? Math.max(...scores) : null
}
