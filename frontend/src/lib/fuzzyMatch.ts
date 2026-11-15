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

function isWordStart(text: string, index: number): boolean {
  if (index === 0) return true
  const prev = text[index - 1]
  return !/[a-z0-9]/i.test(prev) || (/[a-z]/.test(prev) && /[A-Z]/.test(text[index]))
}

/** How well `text` matches `query` under `fuzzyMatch`'s rule, or `null` when it doesn't
 * match at all — the ranking behind Search everywhere (SEARCH-01), which merges endpoints,
 * resources, workflows, variables, environments, projects and commands into one list.
 * An exact name beats a prefix, a prefix beats a substring (earlier and at a word start is
 * better), and any substring beats a scattered subsequence (fewer gaps and more letters at
 * word starts are better). Shorter texts win ties, so `users` outranks `users_archive`. */
export function fuzzyScore(text: string, query: string): number | null {
  const q = query.trim().toLowerCase()
  if (!q) return 0
  const t = text.toLowerCase()
  const lengthPenalty = Math.min(t.length - q.length, 50) / 100
  if (t === q) return 1000
  if (t.startsWith(q)) return 900 - lengthPenalty
  const index = t.indexOf(q)
  if (index !== -1) return 700 + (isWordStart(text, index) ? 100 : 0) - Math.min(index, 50) - lengthPenalty

  let ti = 0
  let gaps = 0
  let wordStarts = 0
  for (let qi = 0; qi < q.length; qi++) {
    const found = t.indexOf(q[qi], ti)
    if (found === -1) return null
    if (qi > 0 && found > ti) gaps += found - ti
    if (isWordStart(text, found)) wordStarts++
    ti = found + 1
  }
  return Math.max(1, 400 + wordStarts * 20 - Math.min(gaps, 300) - lengthPenalty)
}

/** `fuzzyScore` for a query of several words typed in any order: every space-separated word
 * must match `text` (each scored on its own) and the lowest word score counts, so "stats orders"
 * finds "Orders stats". The whole query is scored as one string too and the better of the two
 * wins, so a query that matched in order before ranks exactly as before. One word is just
 * `fuzzyScore`. `null` when the query matches neither way. */
export function fuzzyWordsScore(text: string, query: string): number | null {
  const whole = fuzzyScore(text, query)
  const words = query.trim().split(/\s+/)
  if (words.length < 2) return whole
  let lowest = Infinity
  for (const word of words) {
    const score = fuzzyScore(text, word)
    if (score === null) return whole
    lowest = Math.min(lowest, score)
  }
  return whole === null ? lowest : Math.max(whole, lowest)
}
