import type { JsonTreeBranch, JsonTreeNode } from '@/lib/inferJsonTypes'
import { inferJsonTree } from '@/lib/inferJsonTypes'
import type { CreateFieldPayload } from '@/types/field'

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

/** The `data`/`links`/`meta` checks shared by the strict detector and the dialog's
 *  extra-keys detector. Other root keys are deliberately ignored here: `data` is a non-empty
 *  array whose first item is an object, `links` and `meta` are objects, and `links` has a
 *  `first` field or `meta` has a `current_page` field — mirroring ADR 030's OpenAPI rule. */
function paginatorBranches(
  tree: JsonTreeNode,
): { data: JsonTreeBranch; links: JsonTreeBranch; meta: JsonTreeBranch } | null {
  const data = tree.branches.find((b) => b.key === 'data')
  const links = tree.branches.find((b) => b.key === 'links')
  const meta = tree.branches.find((b) => b.key === 'meta')
  if (!data || !links || !meta) return null
  if (data.kind !== 'array' || !data.arrayLength || data.arrayLength < 1) return null
  if (links.kind !== 'object' || meta.kind !== 'object') return null
  const linksHasFirst = links.node.fields.some((f) => f.key === 'first')
  const metaHasCurrentPage = meta.node.fields.some((f) => f.key === 'current_page')
  if (!linksHasFirst && !metaHasCurrentPage) return null
  return { data, links, meta }
}

/**
 * Detects a Laravel length-aware paginator response: the root object has exactly the keys
 * `data`, `links` and `meta`. Returns the `data` branch so the caller can edit its item node as
 * if it were the root. Returns `null` for any other shape (a plain wrapped list, extra root
 * keys, empty `links`/`meta`, an array `links`, scalar `data`, etc.). `listResponseShape` uses
 * this strict form; the dialog uses `detectPaginatedListWithExtras` for bodies with extra keys.
 */
export function detectPaginatedList(tree: JsonTreeNode): JsonTreeBranch | null {
  if (tree.fields.length > 0 || tree.opaque.length > 0) return null
  if (tree.branches.length !== 3) return null
  return paginatorBranches(tree)?.data ?? null
}

/**
 * The dialog's paginator detector: same `data`/`links`/`meta` checks as `detectPaginatedList`,
 * but any other root key is allowed and returned as an endpoint field payload (ADR 030 §2).
 * `listResponseShape` keeps calling the strict detector, so linking an existing Resource
 * does not change for a body with extra keys.
 */
export function detectPaginatedListWithExtras(
  tree: JsonTreeNode,
): { branch: JsonTreeBranch; extras: CreateFieldPayload[] } | null {
  const paginator = paginatorBranches(tree)
  if (!paginator) return null

  // Scalars first (with their inferred type/nullability), then arrays of scalars, then
  // the remaining object/array branches as untyped fields with no resource link.
  const extras: CreateFieldPayload[] = [
    ...tree.fields.map(
      (f): CreateFieldPayload => ({ name: f.key, type: f.type, nullable: f.nullable, required: !f.nullable }),
    ),
    ...tree.opaque.map(
      (sk): CreateFieldPayload => ({
        name: sk.key,
        type: sk.kind === 'array' ? 'array' : 'object',
        required: true,
        nullable: false,
      }),
    ),
    ...tree.branches
      .filter((b) => b !== paginator.data && b !== paginator.links && b !== paginator.meta)
      .map(
        (b): CreateFieldPayload => ({
          name: b.key,
          type: b.kind === 'array' ? 'array' : 'object',
          required: true,
          nullable: false,
        }),
      ),
  ]
  return { branch: paginator.data, extras }
}

/** How a response body should be linked as a shape (ADR 030): `listResponseShape` recognises the
 *  list forms — a lone `{ "data": [ {…}, … ] }` (wrapped), a top-level non-empty array whose first
 *  item is a plain object (bare), and a Laravel paginator `{ data, links, meta }` (paginated) — and
 *  returns the shape fields to send with the Resource. Anything else (a single object, an array of
 *  scalars, an empty array, invalid JSON) returns `null`, so the caller leaves any hand-set shape
 *  untouched. */
export function listResponseShape(
  body: string,
): { response_shape: 'list' | 'paginated'; response_wrapped: boolean } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return null
  }
  // The wrapped form: a root object whose only key is `data` holding a non-empty array of objects.
  if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const tree = inferJsonTree(parsed)
    if (detectWrappedList(tree)) {
      return { response_shape: 'list', response_wrapped: true }
    }
    // The paginated form: `data` + `links` + `meta` with `links.first` or `meta.current_page`.
    if (detectPaginatedList(tree)) {
      return { response_shape: 'paginated', response_wrapped: true }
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
