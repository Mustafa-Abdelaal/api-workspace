/** Case-insensitive, order-preserving subsequence match — every character of `query` must
 * appear in `text` in the same order, though not necessarily contiguously (e.g. "tks" matches
 * "tasks"). A strict superset of substring matching, so every query that matched before still
 * matches. Shared by every name/path filter in the app (sidebar tree filter, global search)
 * so a slightly misremembered or abbreviated query still surfaces the right result (2026-08-21
 * UX audit, command-palette "fuzzy search" gap). */
export function fuzzyMatch(text: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const t = text.toLowerCase()
  let ti = 0
  for (let qi = 0; qi < q.length; qi++) {
    const found = t.indexOf(q[qi], ti)
    if (found === -1) return false
    ti = found + 1
  }
  return true
}
