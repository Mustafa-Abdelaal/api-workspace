import { describe, expect, it } from 'vitest'
import {
  allDescendantEndpointIds,
  buildFolderTree,
  folderCheckState,
} from './importSelectionTree'
import type { ImportPlanEndpoint, ImportPlanFolder } from './importPostman'

function folder(_id: string, name: string, parentId: string | null, depth: number): ImportPlanFolder {
  return { _id, name, parentId, depth }
}

function endpoint(_id: string, folderId: string | null): ImportPlanEndpoint {
  return {
    _id,
    name: _id,
    method: 'GET',
    path: `/${_id}`,
    authType: 'inherit',
    authConfig: null,
    inheritsCollectionAuth: false,
    description: null,
    queryParams: null,
    folderId,
    dtoFields: [],
    resourceFields: [],
    examples: [],
    headers: null,
    pathParams: null,
    body: null,
    bodyMode: null,
    postmanItemId: _id,
    matchPath: `/${_id}`,
    fieldNotes: {},
  }
}

describe('buildFolderTree', () => {
  it('nests folders under their parent and attaches each endpoint to its own folder', () => {
    const folders = [folder('f1', 'Auth', null, 0), folder('f2', 'Tokens', 'f1', 1)]
    const endpoints = [endpoint('e1', 'f1'), endpoint('e2', 'f2'), endpoint('e3', null)]

    const tree = buildFolderTree(folders, endpoints)

    expect(tree.roots).toHaveLength(1)
    expect(tree.roots[0].folder._id).toBe('f1')
    expect(tree.roots[0].endpoints.map((e) => e._id)).toEqual(['e1'])
    expect(tree.roots[0].childFolders).toHaveLength(1)
    expect(tree.roots[0].childFolders[0].folder._id).toBe('f2')
    expect(tree.roots[0].childFolders[0].endpoints.map((e) => e._id)).toEqual(['e2'])
    expect(tree.rootEndpoints.map((e) => e._id)).toEqual(['e3'])
  })

  it('returns empty roots/rootEndpoints for an empty plan', () => {
    const tree = buildFolderTree([], [])
    expect(tree.roots).toEqual([])
    expect(tree.rootEndpoints).toEqual([])
  })
})

describe('allDescendantEndpointIds', () => {
  it('collects endpoints from a folder and every nested subfolder', () => {
    const folders = [folder('f1', 'Auth', null, 0), folder('f2', 'Tokens', 'f1', 1)]
    const endpoints = [endpoint('e1', 'f1'), endpoint('e2', 'f2')]
    const tree = buildFolderTree(folders, endpoints)

    expect(allDescendantEndpointIds(tree.roots[0]).sort()).toEqual(['e1', 'e2'])
  })
})

describe('folderCheckState', () => {
  it('is unchecked when a folder has no descendant endpoints', () => {
    expect(folderCheckState([], new Set())).toBe('unchecked')
  })

  it('is unchecked when none of the descendants are selected', () => {
    expect(folderCheckState(['e1', 'e2'], new Set())).toBe('unchecked')
  })

  it('is checked when every descendant is selected', () => {
    expect(folderCheckState(['e1', 'e2'], new Set(['e1', 'e2']))).toBe('checked')
  })

  it('is indeterminate when only some descendants are selected', () => {
    expect(folderCheckState(['e1', 'e2'], new Set(['e1']))).toBe('indeterminate')
  })
})
