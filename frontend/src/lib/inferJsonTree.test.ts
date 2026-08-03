import { describe, it, expect } from 'vitest'
import { inferJsonTree } from '@/lib/inferJsonTypes'

describe('inferJsonTree', () => {
  it('infers scalar fields at the root, matching inferJsonTypes behavior', () => {
    const tree = inferJsonTree({ id: 'abc', age: 30, score: 9.5, active: true, notes: null })

    expect(tree.fields).toEqual([
      { key: 'id', type: 'string', nullable: false },
      { key: 'age', type: 'integer', nullable: false },
      { key: 'score', type: 'number', nullable: false },
      { key: 'active', type: 'boolean', nullable: false },
      { key: 'notes', type: 'string', nullable: true },
    ])
    expect(tree.branches).toEqual([])
    expect(tree.opaque).toEqual([])
  })

  it('recurses into a nested object as a branch', () => {
    const tree = inferJsonTree({
      token: 'abc',
      user: { id: '1', email: 'a@b.com' },
    })

    expect(tree.fields).toEqual([{ key: 'token', type: 'string', nullable: false }])
    expect(tree.branches).toHaveLength(1)
    expect(tree.branches[0].key).toBe('user')
    expect(tree.branches[0].kind).toBe('object')
    expect(tree.branches[0].node.fields).toEqual([
      { key: 'id', type: 'string', nullable: false },
      { key: 'email', type: 'string', nullable: false },
    ])
  })

  it('recurses into an array of objects, sampling the first element', () => {
    const tree = inferJsonTree({
      permissions: [
        { id: '1', action: 'read' },
        { id: '2', action: 'write' },
      ],
    })

    expect(tree.branches).toHaveLength(1)
    expect(tree.branches[0].key).toBe('permissions')
    expect(tree.branches[0].kind).toBe('array')
    expect(tree.branches[0].arrayLength).toBe(2)
    expect(tree.branches[0].node.fields).toEqual([
      { key: 'id', type: 'string', nullable: false },
      { key: 'action', type: 'string', nullable: false },
    ])
  })

  it('supports arbitrary depth (matches the LoginResource example tree)', () => {
    const tree = inferJsonTree({
      token: 'abc',
      user: {
        id: '1',
        role: { id: 'r1', name: 'admin' },
      },
    })

    const userBranch = tree.branches[0]
    expect(userBranch.node.fields).toEqual([{ key: 'id', type: 'string', nullable: false }])
    expect(userBranch.node.branches).toHaveLength(1)
    expect(userBranch.node.branches[0].key).toBe('role')
    expect(userBranch.node.branches[0].node.fields).toEqual([
      { key: 'id', type: 'string', nullable: false },
      { key: 'name', type: 'string', nullable: false },
    ])
  })

  it('keeps an array of scalars as a single opaque leaf, not a branch', () => {
    const tree = inferJsonTree({ tags: ['a', 'b', 'c'] })

    expect(tree.branches).toEqual([])
    expect(tree.opaque).toEqual([{ key: 'tags', kind: 'array', arrayLength: 3 }])
  })

  it('keeps an empty array as a single opaque leaf', () => {
    const tree = inferJsonTree({ items: [] })

    expect(tree.branches).toEqual([])
    expect(tree.opaque).toEqual([{ key: 'items', kind: 'array', arrayLength: 0 }])
  })

  it('keeps an array of arrays as a single opaque leaf', () => {
    const tree = inferJsonTree({ matrix: [[1, 2], [3, 4]] })

    expect(tree.branches).toEqual([])
    expect(tree.opaque).toEqual([{ key: 'matrix', kind: 'array', arrayLength: 2 }])
  })

  it('returns empty result for a non-object root (boundary)', () => {
    expect(inferJsonTree(null)).toEqual({ fields: [], branches: [], opaque: [] })
    expect(inferJsonTree([1, 2, 3])).toEqual({ fields: [], branches: [], opaque: [] })
    expect(inferJsonTree('a string')).toEqual({ fields: [], branches: [], opaque: [] })
  })

  it('returns empty result for an empty object (empty state)', () => {
    expect(inferJsonTree({})).toEqual({ fields: [], branches: [], opaque: [] })
  })
})
