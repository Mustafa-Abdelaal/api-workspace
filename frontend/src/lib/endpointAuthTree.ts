import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'
import type { ImportPlanFolder, ImportPlanEndpoint } from '@/lib/importPostman'

/**
 * Adapts the project's real Folder/Endpoint trees into the `ImportPlanFolder`/
 * `ImportPlanEndpoint` shape so the Postman-import picker (`PostmanImportTree.tsx` +
 * `importSelectionTree.ts`'s tri-state tree/selection helpers) can be reused as-is
 * for the "bulk reassign endpoint auth" tool — that picker only ever reads
 * `_id`/`name`/`parentId`/`depth` off a folder and `_id`/`name`/`method`/`path`/
 * `folderId` off an endpoint, so every other `ImportPlanEndpoint` field below is a
 * type-satisfying placeholder, never actually read.
 */
export function toImportPlanFolders(folders: Folder[]): ImportPlanFolder[] {
  const byId = new Map(folders.map((f) => [f.id, f]))
  const depthCache = new Map<string, number>()

  function depthOf(folder: Folder): number {
    const cached = depthCache.get(folder.id)
    if (cached !== undefined) return cached
    const parent = folder.parent_id ? byId.get(folder.parent_id) : undefined
    const depth = parent ? depthOf(parent) + 1 : 0
    depthCache.set(folder.id, depth)
    return depth
  }

  return folders.map((f) => ({ _id: f.id, name: f.name, parentId: f.parent_id, depth: depthOf(f) }))
}

export function toImportPlanEndpoints(endpoints: Endpoint[]): ImportPlanEndpoint[] {
  return endpoints.map((e) => ({
    _id: e.id,
    name: e.name ?? e.path,
    method: e.method,
    path: e.path,
    authType: 'inherit',
    authConfig: null,
    inheritsCollectionAuth: false,
    description: null,
    queryParams: null,
    folderId: e.folder_id,
    dtoFields: [],
    resourceFields: [],
    examples: [],
    headers: null,
    pathParams: null,
    body: null,
    bodyMode: null,
    postmanItemId: e.id,
    matchPath: e.path,
    fieldNotes: {},
  }))
}
