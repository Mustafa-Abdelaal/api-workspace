/**
 * Walks a parsed JSON value using a dot-notation path string.
 * Array segments are addressed by numeric index (e.g. "items.0").
 * Returns the string coercion of the value at the path, or null when
 * the path cannot be resolved or the resolved value is null/undefined.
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
  return String(current)
}
