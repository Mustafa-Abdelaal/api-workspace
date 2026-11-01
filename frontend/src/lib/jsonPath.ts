import type { FieldsByResourceId } from '@/lib/driftValidator'
import type { Field, FieldType } from '@/types/field'

/**
 * Walks a parsed JSON value using a dot-notation path string.
 * Array segments are addressed by numeric index (e.g. "items.0", or "items[0]");
 * a leading "$." root marker is ignored.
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
  // `$.data.items[0].id` and `data.items.0.id` name the same value: drop a leading `$`
  // root marker (older saved rules may carry one) and turn bracket indices
  // (what the response tree's "Copy JSON path" copies) into dot segments.
  const normalized = path
    .trim()
    .replace(/^\$(?=\.|\[|$)/, '')
    .replace(/\[(\d+)\]/g, '.$1')
    .replace(/^\./, '')
  if (!normalized) return null

  const segments = normalized.split('.')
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

export interface ResourceFieldPath {
  path: string
  type: FieldType
}

const EXTRACTABLE_FIELD_TYPES: ReadonlySet<FieldType> = new Set(['string', 'integer', 'number', 'boolean', 'enum'])

/**
 * Flattens a Resource contract into the dot-notation leaf paths `resolveJsonPath`
 * resolves — the "no response yet" counterpart of `flattenJsonPaths`. Object fields
 * with a nested resource recurse into it; array fields with a nested resource
 * recurse into their first item (`items.0.id`). Only primitive leaves are listed,
 * since `resolveJsonPath` never extracts an object or array. A resource that
 * references itself (directly or further down) is walked once per branch.
 */
export function flattenResourceFieldPaths(
  fields: Field[],
  fieldsByResourceId: FieldsByResourceId,
  maxPaths = 200,
  /** Prepended to every path, e.g. `0` when the response root is an array of the fields' object. */
  rootPrefix = '',
): ResourceFieldPath[] {
  const results: ResourceFieldPath[] = []

  function walk(list: Field[], prefix: string, visited: ReadonlySet<string>): void {
    for (const field of list) {
      if (results.length >= maxPaths) return
      const path = prefix ? `${prefix}.${field.name}` : field.name

      if (EXTRACTABLE_FIELD_TYPES.has(field.type)) {
        results.push({ path, type: field.type })
        continue
      }

      const nested = field.resource_id ? fieldsByResourceId.get(field.resource_id) : undefined
      if (!nested || !field.resource_id || visited.has(field.resource_id)) continue
      const nextVisited = new Set(visited).add(field.resource_id)
      if (field.type === 'object') walk(nested, path, nextVisited)
      else if (field.type === 'array') walk(nested, `${path}.0`, nextVisited)
    }
  }

  walk(fields, rootPrefix, new Set())
  return results
}

/**
 * Picks the most likely token path from a list of dot-notation JSON paths.
 * Looks at the last dot-segment of each path (case-insensitive) against a
 * priority list of token-like names. Returns the shallowest matching path
 * (fewest segments); ties go to the earlier name in the list, then to the
 * first path given. Returns `null` when no path matches.
 */
export function pickTokenPath(paths: string[]): string | null {
  const TOKEN_NAMES = [
    'token',
    'access_token',
    'accesstoken',
    'id_token',
    'idtoken',
    'jwt',
    'auth_token',
    'authtoken',
  ] as const

  let bestPath: string | null = null
  let bestDepth = Infinity
  let bestNameIndex = Infinity

  for (const path of paths) {
    const segments = path.split('.')
    const lastSegment = segments[segments.length - 1]?.toLowerCase()
    if (!lastSegment) continue

    const nameIndex = TOKEN_NAMES.indexOf(lastSegment as (typeof TOKEN_NAMES)[number])
    if (nameIndex === -1) continue

    const depth = segments.length
    if (depth < bestDepth || (depth === bestDepth && nameIndex < bestNameIndex)) {
      bestPath = path
      bestDepth = depth
      bestNameIndex = nameIndex
    }
  }

  return bestPath
}
