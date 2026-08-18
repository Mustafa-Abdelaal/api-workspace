import { describe, expect, it } from 'vitest'
import { collectDescendantFolders, descendantIds, subtreeHasEndpoint } from './folderTree'
import { mockEndpoints } from '@/test/handlers'
import type { Folder } from '@/types/folder'

function makeFolder(id: string, parentId: string | null): Folder {
  return {
    id,
    project_id: 'proj_1',
    parent_id: parentId,
    name: id,
    order: 0,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  }
}

// A → B → C, plus an unrelated sibling D at root.
const a = makeFolder('A', null)
const b = makeFolder('B', 'A')
const c = makeFolder('C', 'B')
const d = makeFolder('D', null)
const tree = [a, b, c, d]

function childrenOf(folders: Folder[]) {
  return (parentId: string) => folders.filter((f) => f.parent_id === parentId)
}

describe('descendantIds', () => {
  it('includes the folder itself plus every descendant at any depth', () => {
    expect(descendantIds('A', tree)).toEqual(new Set(['A', 'B', 'C']))
  })

  it('excludes unrelated folders and ancestors', () => {
    const ids = descendantIds('B', tree)
    expect(ids).toEqual(new Set(['B', 'C']))
    expect(ids.has('A')).toBe(false)
    expect(ids.has('D')).toBe(false)
  })

  it('terminates on a cyclic parent_id chain instead of looping forever', () => {
    // Bad data that should never exist server-side (assertNoCycle rejects it) — this
    // proves the iterative fixed-point converges rather than assuming clean input.
    const x = makeFolder('X', 'Y')
    const y = makeFolder('Y', 'X')
    const ids = descendantIds('X', [x, y])
    expect(ids).toEqual(new Set(['X', 'Y']))
  })
})

describe('collectDescendantFolders', () => {
  it('returns every descendant folder at any depth, excluding the folder itself', () => {
    const result = collectDescendantFolders('A', childrenOf(tree))
    expect(result.map((f) => f.id).sort()).toEqual(['B', 'C'])
  })

  it('returns an empty array for a folder with no children', () => {
    expect(collectDescendantFolders('C', childrenOf(tree))).toEqual([])
  })

  it('terminates on a cyclic childrenOf mapping instead of recursing forever', () => {
    const x = makeFolder('X', null)
    const y = makeFolder('Y', null)
    const cyclicChildrenOf = (id: string) => (id === 'X' ? [y] : id === 'Y' ? [x] : [])
    // Each node is visited (and reported) at most once — the guard trades "never re-enter a
    // visited node" for termination, so X appears once as Y's reported child before the
    // second entry into X is cut off, rather than looping forever.
    const result = collectDescendantFolders('X', cyclicChildrenOf)
    expect(result.map((f) => f.id)).toEqual(['Y', 'X'])
  })
})

describe('subtreeHasEndpoint', () => {
  const endpoint = mockEndpoints[0]
  const endpointsInFolder = (folderId: string) => (folderId === 'C' ? [endpoint] : [])

  it('returns true when the folder itself holds a matching endpoint', () => {
    expect(subtreeHasEndpoint('C', (ep) => ep.id === endpoint.id, childrenOf(tree), endpointsInFolder)).toBe(true)
  })

  it('returns true when a descendant folder holds a matching endpoint', () => {
    expect(subtreeHasEndpoint('A', (ep) => ep.id === endpoint.id, childrenOf(tree), endpointsInFolder)).toBe(true)
  })

  it('returns false when no folder in the subtree holds a matching endpoint', () => {
    expect(subtreeHasEndpoint('D', (ep) => ep.id === endpoint.id, childrenOf(tree), endpointsInFolder)).toBe(false)
  })
})
