import type { Endpoint } from '@/types/endpoint'

/** Case-insensitive substring match against an endpoint's name/path — the single filter
 * rule `FolderTreePanel.tsx`'s per-project search already applies, extracted so the P2-5
 * cross-project search reuses the exact same rule instead of a second, drifting copy. */
export function matchesEndpointQuery(endpoint: Endpoint, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (endpoint.name ?? '').toLowerCase().includes(q) || endpoint.path.toLowerCase().includes(q)
}
