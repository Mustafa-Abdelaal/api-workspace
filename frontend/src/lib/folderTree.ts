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
export function collectDescendantFolders(
  folderId: string,
  childrenOf: (parentId: string) => Folder[],
): Folder[] {
  const direct = childrenOf(folderId)
  return direct.flatMap((child) => [child, ...collectDescendantFolders(child.id, childrenOf)])
}
