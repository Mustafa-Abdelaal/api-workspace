import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'

// Shared by forceExpand-filtering (predicate: any endpoint) and active-tab auto-expand
// (predicate: endpoint.id === activeTabId) — a folder's subtree "has" an endpoint if it
// holds one directly, or any descendant folder at any depth does.
export function subtreeHasEndpoint(
  folderId: string,
  predicate: (ep: Endpoint) => boolean,
  childrenOf: (parentId: string) => Folder[],
  endpointsInFolder: (folderId: string) => Endpoint[],
): boolean {
  if (endpointsInFolder(folderId).some(predicate)) return true
  return childrenOf(folderId).some((child) =>
    subtreeHasEndpoint(child.id, predicate, childrenOf, endpointsInFolder),
  )
}

// Every descendant folder at any depth, deepest-first-agnostic (order not significant to
// callers) — used to disclose the real blast radius of deleting a folder with unlimited
// nesting, where a 2-level-cap-era "endpoints move to root" message alone understates it.
// Guards against a cyclic `childrenOf` (bad data slipping past `assertNoCycle`) with a
// visited set — mirrors `descendantIds` below rather than recursing unbounded.
export function collectDescendantFolders(
  folderId: string,
  childrenOf: (parentId: string) => Folder[],
  visited: Set<string> = new Set(),
): Folder[] {
  if (visited.has(folderId)) return []
  visited.add(folderId)
  const direct = childrenOf(folderId)
  return direct.flatMap((child) => [child, ...collectDescendantFolders(child.id, childrenOf, visited)])
}

// The dragged folder's own id + every descendant at any depth — none of these may become
// its new parent without creating a cycle (mirrors `FolderService::assertNoCycle`).
// Cycle-safe by construction: an iterative fixed-point over the flat folder list, so a
// pre-existing bad `parent_id` chain converges instead of looping forever.
export function descendantIds(folderId: string, allFolders: Folder[]): Set<string> {
  const ids = new Set<string>([folderId])
  let changed = true
  while (changed) {
    changed = false
    for (const f of allFolders) {
      if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) {
        ids.add(f.id)
        changed = true
      }
    }
  }
  return ids
}
