import type { ImportPlanFolder, ImportPlanEndpoint } from './importPostman'

export interface FolderTreeNode {
  folder: ImportPlanFolder
  childFolders: FolderTreeNode[]
  endpoints: ImportPlanEndpoint[]
}

export interface FolderTree {
  roots: FolderTreeNode[]
  rootEndpoints: ImportPlanEndpoint[]
}

// Turns the flat, parentId-linked `folders`/`endpoints` arrays from an ImportPlan into
// a real tree — the import selection UI (PostmanImportTree) walks this shape directly
// instead of re-deriving parent/child relationships on every render.
export function buildFolderTree(folders: ImportPlanFolder[], endpoints: ImportPlanEndpoint[]): FolderTree {
  const childFoldersByParent = new Map<string | null, ImportPlanFolder[]>()
  for (const folder of folders) {
    const siblings = childFoldersByParent.get(folder.parentId)
    if (siblings) siblings.push(folder)
    else childFoldersByParent.set(folder.parentId, [folder])
  }

  const endpointsByFolder = new Map<string | null, ImportPlanEndpoint[]>()
  for (const endpoint of endpoints) {
    const siblings = endpointsByFolder.get(endpoint.folderId)
    if (siblings) siblings.push(endpoint)
    else endpointsByFolder.set(endpoint.folderId, [endpoint])
  }

  function build(folder: ImportPlanFolder): FolderTreeNode {
    return {
      folder,
      childFolders: (childFoldersByParent.get(folder._id) ?? []).map(build),
      endpoints: endpointsByFolder.get(folder._id) ?? [],
    }
  }

  return {
    roots: (childFoldersByParent.get(null) ?? []).map(build),
    rootEndpoints: endpointsByFolder.get(null) ?? [],
  }
}

// Every endpoint id nested anywhere under a folder node, recursively — the set a
// folder's own checkbox toggles and reports its tri-state against.
export function allDescendantEndpointIds(node: FolderTreeNode): string[] {
  const ids = node.endpoints.map((e) => e._id)
  for (const child of node.childFolders) ids.push(...allDescendantEndpointIds(child))
  return ids
}

export type CheckState = 'checked' | 'unchecked' | 'indeterminate'

export function folderCheckState(descendantIds: string[], selectedIds: Set<string>): CheckState {
  if (descendantIds.length === 0) return 'unchecked'
  const selectedCount = descendantIds.filter((id) => selectedIds.has(id)).length
  if (selectedCount === 0) return 'unchecked'
  if (selectedCount === descendantIds.length) return 'checked'
  return 'indeterminate'
}
