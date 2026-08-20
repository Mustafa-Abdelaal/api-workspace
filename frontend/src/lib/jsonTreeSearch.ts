/**
 * Case-insensitive check: does this JSON value, its own key, or any descendant's key/value
 * contain `query`? Used by `JsonTreeNode` to filter the response tree down to matching
 * branches and by `ResponseBodyView` to detect a whole-tree no-match state
 * (2026-08-20 UX audit §21/§23 "Response search"). `query` must already be lowercased and
 * trimmed by the caller — an empty `query` always matches.
 */
export function jsonValueMatchesQuery(value: unknown, keyName: string | undefined, query: string): boolean {
  if (!query) return true
  if (keyName?.toLowerCase().includes(query)) return true
  if (value !== null && typeof value === 'object') {
    if (Array.isArray(value)) {
      return value.some((v, i) => jsonValueMatchesQuery(v, `item-${i}`, query))
    }
    return Object.entries(value as Record<string, unknown>).some(([k, v]) => jsonValueMatchesQuery(v, k, query))
  }
  const text = value === null ? 'null' : String(value)
  return text.toLowerCase().includes(query)
}
