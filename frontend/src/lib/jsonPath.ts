/**
 * Walks a parsed JSON value using a dot-notation path string.
 * Array segments are addressed by numeric index (e.g. "items.0").
 * Returns the string coercion of the value at the path, or null when
 * the path cannot be resolved, the resolved value is null/undefined, or the
 * path lands on an object/array rather than a primitive leaf.
 *
 * The non-primitive case returns `null` (not `String(value)`) on purpose: every
 * caller treats the result as a variable *value*, and `String({})` is the literal
 * `"[object Object]"` — which passes the "not found in response" guard and gets
 * saved as if it were a real token (2026-08-17 audit F-V5).
 */
export function resolveJsonPath(json: unknown, path: string): string | null {
  const trimmed = path.trim()
  if (!trimmed) return null

  const segments = trimmed.split('.')
  let current: unknown = json

  for (const segment of segments) {
    if (current === null || current === undefined) return null

    if (Array.isArray(current)) {
      const index = parseInt(segment, 10)
      if (isNaN(index)) return null
      current = current[index]
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[segment]
    } else {
      return null
    }
  }

  if (current === null || current === undefined) return null
  // Objects and arrays are not extractable values — report them as unresolved.
  if (typeof current === 'object') return null
  return String(current)
}

export interface FlattenedJsonPath {
  path: string
  value: string
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Recursively flattens a parsed JSON value into dot-notation leaf paths, using the
 * same array-index-by-number addressing `resolveJsonPath` resolves. Used to power
 * "insert from last run" jsonPath suggestions (Scenario Step Extract Variables) —
 * capped at `maxPaths` so a large response body can't produce an unbounded list.
 */
export function flattenJsonPaths(value: unknown, maxPaths = 50): FlattenedJsonPath[] {
  const results: FlattenedJsonPath[] = []

  function walk(node: unknown, path: string): void {
    if (results.length >= maxPaths) return

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        if (results.length >= maxPaths) return
        walk(node[i], path ? `${path}.${i}` : String(i))
      }
      return
    }

    if (isPlainObject(node)) {
      for (const [key, child] of Object.entries(node)) {
        if (results.length >= maxPaths) return
        walk(child, path ? `${path}.${key}` : key)
      }
      return
    }

    if (node === null || node === undefined || path === '') return
    results.push({ path, value: String(node) })
  }

  walk(value, '')
  return results
}
