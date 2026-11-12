import { describe, it, expect } from 'vitest'
import { folderSiblingOrders } from './importFolderOrder'
import type { ImportPlanFolder } from './importPostman'

function folder(overrides: Partial<ImportPlanFolder> = {}): ImportPlanFolder {
  return {
    _id: 'f1',
    name: 'Folder',
    parentId: null,
    depth: 0,
    ...overrides,
  }
}

describe('folderSiblingOrders', () => {
  it('maps three root folders to 0, 1, 2 in array order', () => {
    const folders = [folder({ _id: 'f1' }), folder({ _id: 'f2' }), folder({ _id: 'f3' })]
    const orders = folderSiblingOrders(folders)

    expect(orders.get('f1')).toBe(0)
    expect(orders.get('f2')).toBe(1)
    expect(orders.get('f3')).toBe(2)
  })

  it('children of two different parents each restart at 0', () => {
    const folders = [
      folder({ _id: 'root1', parentId: null }),
      folder({ _id: 'child1', parentId: 'root1' }),
      folder({ _id: 'child2', parentId: 'root1' }),
      folder({ _id: 'root2', parentId: null }),
      folder({ _id: 'child3', parentId: 'root2' }),
    ]
    const orders = folderSiblingOrders(folders)

    expect(orders.get('root1')).toBe(0)
    expect(orders.get('root2')).toBe(1)
    expect(orders.get('child1')).toBe(0)
    expect(orders.get('child2')).toBe(1)
    expect(orders.get('child3')).toBe(0)
  })

  it('interleaved siblings (root, child, root) keep per-parent indexes', () => {
    const folders = [
      folder({ _id: 'root1', parentId: null }),
      folder({ _id: 'child1', parentId: 'root1' }),
      folder({ _id: 'root2', parentId: null }),
      folder({ _id: 'child2', parentId: 'root2' }),
      folder({ _id: 'child3', parentId: 'root1' }),
    ]
    const orders = folderSiblingOrders(folders)

    expect(orders.get('root1')).toBe(0)
    expect(orders.get('root2')).toBe(1)
    expect(orders.get('child1')).toBe(0)
    expect(orders.get('child2')).toBe(0)
    expect(orders.get('child3')).toBe(1)
  })

  it('empty list gives an empty map', () => {
    const orders = folderSiblingOrders([])
    expect(orders.size).toBe(0)
  })
})