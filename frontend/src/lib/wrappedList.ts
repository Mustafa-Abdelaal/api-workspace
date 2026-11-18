import type { JsonTreeBranch, JsonTreeNode } from '@/lib/inferJsonTypes'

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