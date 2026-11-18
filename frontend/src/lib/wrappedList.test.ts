import { describe, expect, it } from 'vitest'
import { inferJsonTree } from '@/lib/inferJsonTypes'
import { detectWrappedList } from '@/lib/wrappedList'

describe('detectWrappedList', () => {
  it('returns the data branch for a wrapped list', () => {
    const tree = inferJsonTree({ data: [{ id: 1 }] })
    const branch = detectWrappedList(tree)
    expect(branch).not.toBeNull()
    expect(branch!.key).toBe('data')
    expect(branch!.node.fields.map((f) => f.key)).toEqual(['id'])
  })

  it('returns null for a paginated response (extra keys)', () => {
    const tree = inferJsonTree({ data: [{ id: 1 }], meta: { page: 1 } })
    expect(detectWrappedList(tree)).toBeNull()
  })

  it('returns null for an array of scalars under data', () => {
    const tree = inferJsonTree({ data: [1, 2] })
    expect(detectWrappedList(tree)).toBeNull()
  })

  it('returns null when the wrapper key is not data', () => {
    const tree = inferJsonTree({ items: [{ id: 1 }] })
    expect(detectWrappedList(tree)).toBeNull()
  })

  it('returns null when data is an object, not an array', () => {
    const tree = inferJsonTree({ data: { id: 1 } })
    expect(detectWrappedList(tree)).toBeNull()
  })

  it('returns null for an empty data array', () => {
    const tree = inferJsonTree({ data: [] })
    expect(detectWrappedList(tree)).toBeNull()
  })

  it('returns null when the root has other fields besides data', () => {
    const tree = inferJsonTree({ id: 1, data: [{ id: 2 }] })
    expect(detectWrappedList(tree)).toBeNull()
  })
})