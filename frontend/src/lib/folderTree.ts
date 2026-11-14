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

// The breadcrumb of one folder: its name and every ancestor's, from the project's root
// folder down to `folderId`, joined with ` / ` (the same the Postman import preview uses).
// '' for a null or unknown id; a visited set stops on a cyclic `parent_id` chain so bad
// data can't loop forever (mirrors `descendantIds` and `collectDescendantFolders`).
export function folderPathLabel(folderId: string | null, folders: Folder[]): string {
  const path: string[] = []
  const visited = new Set<string>()
  let current: Folder | undefined = folderId ? folders.find((f) => f.id === folderId) : undefined
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    path.unshift(current.name)
    const parentId = current.parent_id
    current = parentId ? folders.find((f) => f.id === parentId) : undefined
  }
  return path.join(' / ')
}

export type FolderDropPosition = 'before' | 'after' | 'inside'

// A folder drag used to only ever re-parent (audit §5 P1 — dragging a folder onto
// another's row always nested it, with no way to place it *beside* the target). Splits
// each drop target's own row into thirds: the outer thirds mean "insert as a sibling
// here", matching the file-explorer convention the handbook describes; the middle third
// keeps the pre-existing re-parent-as-child behavior. `relativeY` is the dragged item's
// vertical center as a 0..1 fraction of the target row's own height (0 = target's top
// edge, 1 = target's bottom edge) — values outside that range (fast pointer movement)
// still resolve sensibly since the comparisons aren't clamped to it.
export function resolveDropPosition(relativeY: number): FolderDropPosition {
  if (relativeY < 1 / 3) return 'before'
  if (relativeY > 2 / 3) return 'after'
  return 'inside'
}

// Computes the { parent_id, order } a folder drag-and-drop should write for a given
// target row and resolved position. 'inside' re-parents the dragged folder as the
// target's child, appended after its existing children (unchanged append-at-end
// convention — mirrors "New Subfolder" and the pre-existing drag behavior). 'before'/
// 'after' insert the dragged folder as a sibling of the target, in the target's own
// parent — which may differ from the dragged folder's current parent — using the same
// dense-index convention `FolderTreePanel.tsx`'s endpoint same-folder reorder already
// uses (a single-row order write, not a batch renumber of every sibling).
export function computeFolderMoveTarget(
  draggedId: string,
  target: Folder,
  position: FolderDropPosition,
  allFolders: Folder[],
): { parent_id: string | null; order: number } {
  if (position === 'inside') {
    const children = allFolders.filter((f) => f.parent_id === target.id && f.id !== draggedId)
    const order = children.length > 0 ? Math.max(...children.map((f) => f.order)) + 1 : 0
    return { parent_id: target.id, order }
  }

  const siblings = allFolders
    .filter((f) => f.parent_id === target.parent_id && f.id !== draggedId)
    .sort((a, b) => a.order - b.order)
  const targetIndex = siblings.findIndex((f) => f.id === target.id)
  const order = position === 'before' ? targetIndex : targetIndex + 1
  return { parent_id: target.parent_id, order }
}

/** The sidebar's root drop zone's droppable id (`FolderTreePanel`). */
export const ROOT_DROP_ID = '__root__'

/** The folder an endpoint dropped on `overId` lands in: the root zone, a folder row, or the
 *  folder of the endpoint row it's dropped on; anything else keeps `current`. */
export function endpointDropFolderId(
  overId: string,
  current: string | null,
  folders: Pick<Folder, 'id'>[],
  endpoints: Pick<Endpoint, 'id' | 'folder_id'>[],
): string | null {
  if (overId === ROOT_DROP_ID) return null
  if (folders.some((f) => f.id === overId)) return overId
  const overEndpoint = endpoints.find((e) => e.id === overId)
  return overEndpoint ? overEndpoint.folder_id : current
}

/** Whether dropping `dragged` on `overId` would move a placement-locked endpoint (source-managed,
 *  ADR 038 §2) into another folder. Reordering it within its own folder is allowed. */
export function isLockedEndpointMove(
  dragged: Pick<Endpoint, 'folder_id'>,
  overId: string,
  placementLocked: boolean,
  folders: Pick<Folder, 'id'>[],
  endpoints: Pick<Endpoint, 'id' | 'folder_id'>[],
): boolean {
  return placementLocked && endpointDropFolderId(overId, dragged.folder_id, folders, endpoints) !== dragged.folder_id
}
