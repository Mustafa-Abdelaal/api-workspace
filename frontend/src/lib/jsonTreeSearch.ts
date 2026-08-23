/** Caches "does any descendant of this object/array (ignoring its own keyName, checked
 *  separately below) match this query" — keyed by the value's own object identity, so the
 *  same subtree asked about the same query more than once (e.g. `JsonTreeNode`'s parent
 *  filtering a child, then that child re-deriving the identical thing for its own render)
 *  reuses the answer instead of re-walking it (2026-08-22 UX audit follow-up — this
 *  recursive scan was previously re-run from scratch at every level of nesting on every
 *  keystroke). A `WeakMap` key means an old response's cache entries are freed automatically
 *  once nothing else references that response anymore — no manual cache invalidation needed. */
const _descendantMatchCache = new WeakMap<object, Map<string, boolean>>()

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
    const cache = _descendantMatchCache.get(value)
    const cached = cache?.get(query)
    if (cached !== undefined) return cached

    const result = Array.isArray(value)
      ? value.some((v, i) => jsonValueMatchesQuery(v, `item-${i}`, query))
      : Object.entries(value as Record<string, unknown>).some(([k, v]) => jsonValueMatchesQuery(v, k, query))

    if (cache) {
      cache.set(query, result)
    } else {
      _descendantMatchCache.set(value, new Map([[query, result]]))
    }
    return result
  }
  const text = value === null ? 'null' : String(value)
  return text.toLowerCase().includes(query)
}
