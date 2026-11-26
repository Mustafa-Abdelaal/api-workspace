import type { JsonTreeBranch, JsonTreeNode } from '@/lib/inferJsonTypes'
import { inferJsonTree } from '@/lib/inferJsonTypes'

/**
 * Detects a wrapped list response: the root object has exactly one key named `data`,
 * and its value is a non-empty array whose first item is an object. Returns the
 * `data` branch so the caller can edit its item node as if it were the root.
 * Returns `null` for any other shape (paginated responses, top-level arrays, etc.).
 */
export function detectWrappedList(tree: JsonTreeNode): JsonTreeBranch | null {
  if (tree.fields.length > 0 || tree.opaque.length > 0) return null
  if (tree.branches.length !== 1) return null
  const [branch] = tree.branches
  if (branch.key !== 'data' || branch.kind !== 'array') return null
  // The branch only exists when the array's first item is an object (inferJsonTree
  // creates an array branch only for arrays of objects), and arrayLength reflects
  // the source array, so a non-empty array is required.
  if (!branch.arrayLength || branch.arrayLength < 1) return null
  return branch
}

/** How a response body should be linked as a shape (ADR 030): `listResponseShape` recognises the
 *  two list forms — a lone `{ "data": [ {…}, … ] }` (wrapped) and a top-level non-empty array whose
 *  first item is a plain object (bare) — and returns the shape fields to send with the Resource.
 *  Anything else (a single object, a paginated `data`+`links`+`meta` body, an array of scalars, an
 *  empty array, invalid JSON) returns `null`, so the caller leaves any hand-set shape untouched. */
export function listResponseShape(
  body: string,
): { response_shape: 'list'; response_wrapped: boolean } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return null
  }
  // The wrapped form: a root object whose only key is `data` holding a non-empty array of objects.
  if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
    if (detectWrappedList(inferJsonTree(parsed))) {
      return { response_shape: 'list', response_wrapped: true }
    }
    return null
  }
  // The bare form: a top-level non-empty array whose first item is a plain object.
  if (Array.isArray(parsed) && parsed.length > 0) {
    const [first] = parsed
    if (first !== null && typeof first === 'object' && !Array.isArray(first)) {
      return { response_shape: 'list', response_wrapped: false }
    }
  }
  return null
}
