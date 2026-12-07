import { describe, expect, it } from 'vitest'
import { inferJsonTree } from '@/lib/inferJsonTypes'
import {
  detectPaginatedList,
  detectPaginatedListWithExtras,
  detectWrappedList,
  listResponseShape,
} from '@/lib/wrappedList'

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

describe('detectPaginatedList', () => {
  const PAGINATED_BODY = {
    data: [{ id: 1 }],
    links: { first: 'a', last: 'b', prev: null, next: null },
    meta: { current_page: 1, total: 1 },
  }

  it('returns the data branch for a real paginator body', () => {
    const tree = inferJsonTree(PAGINATED_BODY)
    const branch = detectPaginatedList(tree)
    expect(branch).not.toBeNull()
    expect(branch!.key).toBe('data')
    expect(branch!.node.fields.map((f) => f.key)).toEqual(['id'])
  })

  it('returns null when the root has an extra key (success)', () => {
    const tree = inferJsonTree({ ...PAGINATED_BODY, success: true })
    expect(detectPaginatedList(tree)).toBeNull()
  })

  it('returns null for data + meta without links', () => {
    const tree = inferJsonTree({ data: [{ id: 1 }], meta: { page: 1 } })
    expect(detectPaginatedList(tree)).toBeNull()
  })

  it('returns null for empty links + meta (no first or current_page)', () => {
    const tree = inferJsonTree({ data: [{ id: 1 }], links: {}, meta: {} })
    expect(detectPaginatedList(tree)).toBeNull()
  })

  it('returns null for data of scalars', () => {
    const tree = inferJsonTree({ data: [1, 2], links: { first: 'a' }, meta: { current_page: 1 } })
    expect(detectPaginatedList(tree)).toBeNull()
  })

  it('returns null when links is an array', () => {
    const tree = inferJsonTree({ data: [{ id: 1 }], links: [{ rel: 'first' }], meta: { current_page: 1 } })
    expect(detectPaginatedList(tree)).toBeNull()
  })
})

describe('detectPaginatedListWithExtras', () => {
  const PAGINATED_BODY = {
    data: [{ id: 1 }],
    links: { first: 'a', last: 'b', prev: null, next: null },
    meta: { current_page: 1, per_page: 15, total: 1 },
  }

  it('returns the data branch and every other root key as an ordered field payload', () => {
    const tree = inferJsonTree({
      ...PAGINATED_BODY,
      success: true,
      message: null,
      tags: ['a'],
      pagination_info: { x: 1 },
    })
    const result = detectPaginatedListWithExtras(tree)
    expect(result).not.toBeNull()
    expect(result!.branch.key).toBe('data')
    expect(result!.branch.node.fields.map((f) => f.key)).toEqual(['id'])
    expect(result!.extras).toEqual([
      { name: 'success', type: 'boolean', nullable: false, required: true },
      { name: 'message', type: 'string', nullable: true, required: false },
      { name: 'tags', type: 'array', nullable: false, required: true },
      { name: 'pagination_info', type: 'object', nullable: false, required: true },
    ])
  })

  it('returns an empty extras list for a paginator body with no other root keys', () => {
    const result = detectPaginatedListWithExtras(inferJsonTree(PAGINATED_BODY))
    expect(result).not.toBeNull()
    expect(result!.extras).toEqual([])
  })

  it('returns null for data + meta without links', () => {
    expect(detectPaginatedListWithExtras(inferJsonTree({ data: [{ id: 1 }], meta: { page: 1 } }))).toBeNull()
  })
})

describe('listResponseShape', () => {
  it('returns a wrapped list for a {data:[…]} body', () => {
    expect(listResponseShape('{"data":[{"id":1}]}')).toEqual({ response_shape: 'list', response_wrapped: true })
  })

  it('returns a paginated shape for a real paginator body', () => {
    expect(
      listResponseShape(
        '{"data":[{"id":1}],"links":{"first":"a","last":"b","prev":null,"next":null},"meta":{"current_page":1,"total":1}}',
      ),
    ).toEqual({ response_shape: 'paginated', response_wrapped: true })
  })

  it('returns a bare list for a top-level array of objects', () => {
    expect(listResponseShape('[{"id":1}]')).toEqual({ response_shape: 'list', response_wrapped: false })
  })

  it('returns null for a single object', () => {
    expect(listResponseShape('{"id":1}')).toBeNull()
  })

  it('returns null for a paginated body (data + links + meta)', () => {
    expect(listResponseShape('{"data":[{"id":1}],"links":{},"meta":{}}')).toBeNull()
  })

  it('returns null for an array of scalars and for an empty array', () => {
    expect(listResponseShape('[1,2]')).toBeNull()
    expect(listResponseShape('[]')).toBeNull()
  })

  it('returns null for invalid JSON', () => {
    expect(listResponseShape('not json')).toBeNull()
  })
})
