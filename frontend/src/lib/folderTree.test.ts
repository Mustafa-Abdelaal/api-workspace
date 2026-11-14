import { describe, expect, it } from 'vitest'
import {
  endpointDropFolderId,
  folderPathLabel,
  isLockedEndpointMove,
  ROOT_DROP_ID,
  collectDescendantFolders,
  computeFolderMoveTarget,
  descendantIds,
  resolveDropPosition,
  subtreeHasEndpoint,
} from './folderTree'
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

describe('resolveDropPosition', () => {
  it('resolves the top third to before', () => {
    expect(resolveDropPosition(0)).toBe('before')
    expect(resolveDropPosition(0.32)).toBe('before')
  })

  it('resolves the middle third to inside', () => {
    expect(resolveDropPosition(0.34)).toBe('inside')
    expect(resolveDropPosition(0.5)).toBe('inside')
    expect(resolveDropPosition(0.66)).toBe('inside')
  })

  it('resolves the bottom third to after', () => {
    expect(resolveDropPosition(0.68)).toBe('after')
    expect(resolveDropPosition(1)).toBe('after')
  })
})

describe('computeFolderMoveTarget', () => {
  // Root siblings P (order 0), Q (order 1), R (order 2).
  const p = makeFolder('P', null)
  const q = { ...makeFolder('Q', null), order: 1 }
  const r = { ...makeFolder('R', null), order: 2 }
  const siblings = [p, q, r]

  it("'inside' re-parents as a child, appended after existing children", () => {
    const child = { ...makeFolder('CHILD', 'Q'), order: 0 }
    const result = computeFolderMoveTarget('R', q, 'inside', [...siblings, child])
    expect(result).toEqual({ parent_id: 'Q', order: 1 })
  })

  it("'inside' on a childless target starts at order 0", () => {
    const result = computeFolderMoveTarget('R', q, 'inside', siblings)
    expect(result).toEqual({ parent_id: 'Q', order: 0 })
  })

  it("'before' inserts as a sibling immediately ahead of the target", () => {
    // Drag R to before Q — R lands at Q's own index once R is excluded from the list.
    const result = computeFolderMoveTarget('R', q, 'before', siblings)
    expect(result).toEqual({ parent_id: null, order: 1 })
  })

  it("'after' inserts as a sibling immediately behind the target", () => {
    // Drag R to after P.
    const result = computeFolderMoveTarget('R', p, 'after', siblings)
    expect(result).toEqual({ parent_id: null, order: 1 })
  })

  it('before/after can move the dragged folder into a different parent than it currently has', () => {
    // Drag a folder currently under some other parent to before Q at the root.
    const result = computeFolderMoveTarget('OTHER', q, 'before', siblings)
    expect(result).toEqual({ parent_id: null, order: 1 })
  })
})

describe('endpointDropFolderId', () => {
  const folders = [{ id: 'f1' }, { id: 'f2' }]
  const endpoints = [{ id: 'e1', folder_id: 'f1' }, { id: 'e2', folder_id: 'f2' }, { id: 'e3', folder_id: null }]

  it('maps the root zone to null, a folder row to itself and an endpoint row to its folder', () => {
    expect(endpointDropFolderId(ROOT_DROP_ID, 'f1', folders, endpoints)).toBeNull()
    expect(endpointDropFolderId('f2', 'f1', folders, endpoints)).toBe('f2')
    expect(endpointDropFolderId('e2', 'f1', folders, endpoints)).toBe('f2')
    expect(endpointDropFolderId('e3', 'f1', folders, endpoints)).toBeNull()
  })

  it('keeps the current folder over anything unknown', () => {
    expect(endpointDropFolderId('nope', 'f1', folders, endpoints)).toBe('f1')
  })
})

describe('isLockedEndpointMove (ADR 038 §2)', () => {
  const folders = [{ id: 'f1' }, { id: 'f2' }]
  const endpoints = [{ id: 'e1', folder_id: 'f1' }, { id: 'e2', folder_id: 'f1' }, { id: 'e3', folder_id: 'f2' }]
  const dragged = { folder_id: 'f1' }

  it('refuses a locked endpoint\'s move into another folder, by folder row, endpoint row or the root zone', () => {
    expect(isLockedEndpointMove(dragged, 'f2', true, folders, endpoints)).toBe(true)
    expect(isLockedEndpointMove(dragged, 'e3', true, folders, endpoints)).toBe(true)
    expect(isLockedEndpointMove(dragged, ROOT_DROP_ID, true, folders, endpoints)).toBe(true)
  })

  it('allows a locked endpoint to reorder within its own folder', () => {
    expect(isLockedEndpointMove(dragged, 'e2', true, folders, endpoints)).toBe(false)
    expect(isLockedEndpointMove(dragged, 'f1', true, folders, endpoints)).toBe(false)
  })

  it('allows a locked endpoint at the root to reorder at the root', () => {
    expect(isLockedEndpointMove({ folder_id: null }, ROOT_DROP_ID, true, folders, endpoints)).toBe(false)
  })

  it('never refuses an unlocked endpoint', () => {
    expect(isLockedEndpointMove(dragged, 'f2', false, folders, endpoints)).toBe(false)
    expect(isLockedEndpointMove(dragged, ROOT_DROP_ID, false, folders, endpoints)).toBe(false)
  })
})

describe('folderPathLabel', () => {
  const users = makeFolder('Users', null)
  const admin = { ...makeFolder('Admin', 'Users'), name: 'Admin' }
  const tree = [users, admin]

  it('gives a root folder its own name', () => {
    expect(folderPathLabel(users.id, tree)).toBe('Users')
  })

  it('joins the names from the root folder down with " / "', () => {
    expect(folderPathLabel(admin.id, tree)).toBe('Users / Admin')
  })

  it('returns "" for a null id and an unknown id', () => {
    expect(folderPathLabel(null, tree)).toBe('')
    expect(folderPathLabel('no-such-folder', tree)).toBe('')
  })

  it('terminates on a cyclic parent_id chain instead of looping forever', () => {
    const x = makeFolder('X', 'Y')
    const y = makeFolder('Y', 'X')
    expect(folderPathLabel('X', [x, y])).toBe('Y / X')
  })
})
